-- 2026-12-30 owner request: finish what was still missing, show the real profile name on the blogs, pictures on profiles.
--  1. profile pictures (icon and cover) in Supabase Storage, own folder only, more links, name history, page of the author
--  2. blogs show the CURRENT profile (name, title, icon) of their writer, also in the title of a personal blog
--  3. shared media library for articles and blog posts (Q164)
--  4. entries the staff keep themselves: contact links, service status, incidents, teasers, archive (Q111 Q131 Q134 Q183–Q189)
--  5. corrections of interface texts per language (Q234)
--  6. a community link can be marked as closed
-- Safe to run more than once. Clients never touch the tables: read-only views and security definer functions only.

-- ------------------------------------------------------------------ 0. helpers
-- signed-in staff member, ACTIVE, not expired, two-step verification done where the role needs it → author_id, else null
create or replace function public.staff_author() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff_accounts;
begin
  if auth.uid() is null then return null; end if;
  select * into s from public.staff_accounts where user_id = auth.uid();
  if not found or s.status <> 'ACTIVE' or (s.access_expires_at is not null and s.access_expires_at <= now()) then return null; end if;
  if public.is_privileged(s.role) and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then return null; end if;
  return s.author_id;
end $$;
revoke all on function public.staff_author() from public, anon;
grant execute on function public.staff_author() to authenticated;

-- ------------------------------------------------------------------ 1. profiles
alter table public.public_author_profiles
  add column if not exists cover_path text,
  add column if not exists links jsonb not null default '[]'::jsonb,
  add column if not exists site_id text;             -- id of the author page in the site (authors.json), e.g. cartoon
alter table public.public_author_profiles drop constraint if exists public_author_profiles_cover_path;
alter table public.public_author_profiles add constraint public_author_profiles_cover_path
  check (cover_path is null or cover_path ~ '^avatars/[a-z0-9/_-]+\.(webp|png|jpg)$');
alter table public.public_author_profiles drop constraint if exists public_author_profiles_site_id;
alter table public.public_author_profiles add constraint public_author_profiles_site_id
  check (site_id is null or site_id ~ '^[a-z0-9][a-z0-9-]{0,39}$');
create unique index if not exists public_author_profiles_site_id_key on public.public_author_profiles (site_id) where site_id is not null;

-- former names, for staff only (publishing an old name could reveal more than its owner wants)
create table if not exists public.author_name_history (
  id bigint generated always as identity primary key,
  author_id uuid not null references public.public_author_profiles (author_id),
  old_name text not null,
  new_name text not null,
  changed_by uuid references public.public_author_profiles (author_id),
  at timestamptz not null default now()
);
create index if not exists author_name_history_author on public.author_name_history (author_id, at desc);
alter table public.author_name_history enable row level security;
revoke all on public.author_name_history from anon, authenticated;
create or replace function public.keep_name_history() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.author_name_history (author_id, old_name, new_name, changed_by)
    values (new.author_id, old.display_name, new.display_name, (select author_id from public.staff_accounts where user_id = auth.uid()));
  return new;
end $$;
drop trigger if exists profile_name_history on public.public_author_profiles;
create trigger profile_name_history after update of display_name on public.public_author_profiles
  for each row when (old.display_name is distinct from new.display_name) execute function public.keep_name_history();

-- Own profile. The name itself is changed by administrators and above only (Q010); the pictures have their own function,
-- so p_avatar_path (kept for older pages) is ignored and saving the text never removes a picture.
create or replace function public.update_my_profile(p_display_name text, p_title_label text, p_team text, p_bio text,
  p_languages public.locale_code[], p_profile_url text, p_public_visible boolean, p_avatar_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.staff_accounts; nm text;
begin
  select * into s from public.staff_accounts where user_id = auth.uid();
  if not found or s.status <> 'ACTIVE' then raise exception 'permission denied' using errcode = '42501'; end if;
  select display_name into nm from public.public_author_profiles where author_id = s.author_id;
  if trim(p_display_name) is distinct from nm and not public.is_privileged(s.role) then
    raise exception 'permission denied: name change' using errcode = '42501';
  end if;
  update public.public_author_profiles set display_name = trim(p_display_name), title_label = nullif(p_title_label, ''),
    team = nullif(p_team, ''), bio = nullif(p_bio, ''), languages = coalesce(p_languages, '{}'),
    profile_url = nullif(p_profile_url, ''), public_visible = p_public_visible, updated_at = now()
   where author_id = s.author_id;
  perform public.audit('profile.update', 'author', s.author_id::text);
end $$;

-- up to six links: [{"label": "X", "url": "https://…", "kind": "sns" | "site"}]
create or replace function public.set_my_links(p_links jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.staff_author(); l jsonb; clean jsonb := '[]'::jsonb;
begin
  if me is null then raise exception 'permission denied' using errcode = '42501'; end if;
  if jsonb_typeof(coalesce(p_links, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_links, '[]'::jsonb)) > 6 then raise exception 'invalid links'; end if;
  for l in select * from jsonb_array_elements(coalesce(p_links, '[]'::jsonb)) loop
    if char_length(trim(coalesce(l ->> 'label', ''))) not between 1 and 40 or char_length(coalesce(l ->> 'url', '')) > 300
       or coalesce(l ->> 'url', '') !~ '^https://[^\s"<>]+$' then raise exception 'invalid links'; end if;
    clean := clean || jsonb_build_object('label', trim(l ->> 'label'), 'url', l ->> 'url', 'kind', case when l ->> 'kind' = 'sns' then 'sns' else 'site' end);
  end loop;
  update public.public_author_profiles set links = clean, updated_at = now() where author_id = me;
  perform public.audit('profile.links', 'author', me::text, jsonb_build_object('count', jsonb_array_length(clean)));
end $$;

-- Own picture: 'avatar' or 'cover'. The file must already be in the caller's own folder. Returns the replaced path so the
-- page can remove the old file. An empty path removes the picture.
create or replace function public.set_my_picture(p_kind text, p_path text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.staff_author(); old text; v text := nullif(trim(coalesce(p_path, '')), '');
begin
  if me is null then raise exception 'permission denied' using errcode = '42501'; end if;
  if p_kind not in ('avatar', 'cover') then raise exception 'invalid kind'; end if;
  if v is not null then
    if v not like 'avatars/' || me::text || '/%' then raise exception 'permission denied: folder' using errcode = '42501'; end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'avatars' and 'avatars/' || o.name = v) then raise exception 'file not found'; end if;
  end if;
  select case when p_kind = 'avatar' then avatar_path else cover_path end into old from public.public_author_profiles where author_id = me;
  if p_kind = 'avatar' then update public.public_author_profiles set avatar_path = v, updated_at = now() where author_id = me;
  else update public.public_author_profiles set cover_path = v, updated_at = now() where author_id = me; end if;
  perform public.audit('profile.picture', 'author', me::text, jsonb_build_object('kind', p_kind, 'set', v is not null));
  return case when old is distinct from v then old end;
end $$;

-- staff managers: rename someone, connect an account to its author page, take an unsuitable picture down
create or replace function public.manage_author(p_user_id uuid, p_display_name text default null, p_site_id text default null,
  p_remove_pictures boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.require_cap('staff.manage'); s public.staff_accounts;
begin
  select * into s from public.staff_accounts where user_id = p_user_id;
  if not found then raise exception 'not found'; end if;
  if public.is_privileged(s.role) and s.user_id <> auth.uid() then perform public.require_cap('staff.manage_privileged'); end if;
  update public.public_author_profiles set
      display_name = coalesce(nullif(trim(p_display_name), ''), display_name),
      site_id = case when p_site_id is null then site_id else nullif(trim(p_site_id), '') end,
      avatar_path = case when p_remove_pictures then null else avatar_path end,
      cover_path = case when p_remove_pictures then null else cover_path end, updated_at = now()
   where author_id = s.author_id;
  perform public.audit('profile.manage', 'author', s.author_id::text,
    jsonb_build_object('renamed', nullif(trim(p_display_name), '') is not null, 'site_id', p_site_id, 'pictures_removed', p_remove_pictures));
end $$;

create or replace function public.name_history(p_author_id uuid default null) returns table (old_name text, new_name text, changed_by text, at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.staff_author();
begin
  if me is null or (p_author_id is not null and p_author_id <> me and not public.has_cap('staff.read')) then raise exception 'permission denied' using errcode = '42501'; end if;
  return query select h.old_name, h.new_name, p.display_name, h.at from public.author_name_history h
    left join public.public_author_profiles p on p.author_id = h.changed_by
    where h.author_id = coalesce(p_author_id, me) order by h.at desc limit 100;
end $$;

drop function if exists public.staff_directory();
create function public.staff_directory() returns table (user_id uuid, author_id uuid, staff_code text, display_name text, role public.staff_role,
  status public.account_status, invited_at timestamptz, joined_at timestamptz, published_count bigint, avatar_path text, site_id text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_cap('staff.read') then return; end if;
  return query select s.user_id, s.author_id, p.staff_code, p.display_name, s.role, s.status, s.invited_at, s.joined_at,
      (select count(*) from public.content_items c where c.original_author_id = s.author_id and c.status = 'published'), p.avatar_path, p.site_id
    from public.staff_accounts s join public.public_author_profiles p using (author_id) order by s.invited_at;
end $$;

create or replace function public.my_staff_context() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff_accounts; p public.public_author_profiles;
begin
  if auth.uid() is null then return null; end if;
  select * into s from public.staff_accounts where user_id = auth.uid();
  if not found then return null; end if;
  select * into p from public.public_author_profiles where author_id = s.author_id;
  return jsonb_build_object(
    'role', s.role, 'level', public.role_level(s.role), 'status', s.status, 'author_id', s.author_id, 'staff_code', p.staff_code,
    'display_name', p.display_name, 'title_label', p.title_label, 'team', p.team, 'bio', p.bio,
    'languages', to_jsonb(p.languages), 'profile_url', p.profile_url, 'public_visible', p.public_visible,
    'avatar_path', p.avatar_path, 'cover_path', p.cover_path, 'links', p.links, 'site_id', p.site_id,
    'can_rename', public.is_privileged(s.role),
    'mfa_required', public.is_privileged(s.role),
    'aal', coalesce(auth.jwt() ->> 'aal', 'aal1'),
    'access_expires_at', s.access_expires_at,
    'capabilities', case when not public.is_privileged(s.role) or coalesce(auth.jwt() ->> 'aal','aal1') = 'aal2'
                         then to_jsonb(public.effective_caps(s)) else '[]'::jsonb end);
end $$;

-- ------------------------------------------------------------------ 2. blogs show the current profile
-- Writer of a personal blog: the bound account, or — before its first post — the only active account with the blog's role.
create or replace view public.blog_owners with (security_barrier = true) as
  select b.id as blog_id, coalesce(b.owner_author_id,
      (select (array_agg(s.author_id))[1] from public.staff_accounts s where s.role = b.owner_role and s.status = 'ACTIVE' having count(*) = 1)) as author_id
    from public.blogs b where b.kind = 'personal';
revoke all on public.blog_owners from anon, authenticated;

create or replace view public.public_authors with (security_barrier = true) as
  select p.author_id, p.staff_code, p.display_name, p.avatar_path, p.title_label, p.team, p.bio, p.languages, p.profile_url,
         p.cover_path, p.links, coalesce(p.site_id, (select min(o.blog_id) from public.blog_owners o where o.author_id = p.author_id)) as site_id
    from public.public_author_profiles p where p.public_visible;

-- the stored titles use the name known on 2026-12-20 ("Cartoon のブログ"); it is replaced by the name in the profile
create or replace view public.public_blogs with (security_barrier = true) as
  select b.id, b.kind,
         case when a.display_name is null then b.title else replace(b.title, b.owner_name, a.display_name) end as title,
         case when a.display_name is null then b.title_en else replace(b.title_en, b.owner_name, a.display_name) end as title_en,
         case when a.display_name is null then b.description else replace(b.description, b.owner_name, a.display_name) end as description,
         case when a.display_name is null then b.description_en else replace(b.description_en, b.owner_name, a.display_name) end as description_en,
         b.sort,
         case when a.display_name is not null then jsonb_build_object('author_id', a.author_id, 'display_name', a.display_name,
           'title_label', a.title_label, 'avatar_path', a.avatar_path) end as owner
    from public.blogs b
    left join public.blog_owners o on o.blog_id = b.id
    left join public.public_author_profiles a on a.author_id = o.author_id and a.public_visible;

-- posts: author_snapshot now carries the profile as it is today (name, title, icon), not as it was when published
create or replace view public.published_blog_posts with (security_barrier) as
  select p.id, p.blog_id, p.slug, p.title, p.body_md, p.tags, p.mood, p.published_at, p.updated_at,
         case when a.public_visible then jsonb_build_object('author_id', a.author_id, 'display_name', a.display_name,
                'title_label', a.title_label, 'avatar_path', a.avatar_path)
              else jsonb_build_object('author_id', p.author_id, 'display_name', 'TEAM RASCO') end as author_snapshot
    from public.blog_posts p join public.public_author_profiles a on a.author_id = p.author_id
   where p.status = 'published' and p.published_at <= now() and public.feature_on('blog');

-- the staff screen lists the blogs under the same names
create or replace function public.blog_writable() returns table (id text, kind text, title text)
language sql stable security definer set search_path = '' as $$
  select b.id, b.kind, b.title from public.public_blogs b where public.blog_can_write(b.id) order by b.sort, b.id
$$;

-- ------------------------------------------------------------------ 3. files: profile pictures and the shared media library
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', true, 1048576, array['image/webp', 'image/png', 'image/jpeg']),
  ('media', 'media', true, 10485760, array['image/webp', 'image/png', 'image/jpeg', 'image/gif', 'application/pdf'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table if not exists public.media_items (
  id uuid primary key default gen_random_uuid(),
  path text not null unique check (path ~ '^media/[a-z0-9/_-]+\.(webp|png|jpg|gif|pdf)$'),
  title text not null check (char_length(title) between 1 and 120),
  alt text check (alt is null or char_length(alt) <= 300),
  credit text check (credit is null or char_length(credit) <= 200),
  width integer check (width is null or width between 1 and 20000),
  height integer check (height is null or height between 1 and 20000),
  bytes integer not null check (bytes between 1 and 10485760),
  uploaded_by uuid not null references public.public_author_profiles (author_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.media_items enable row level security;
revoke all on public.media_items from anon, authenticated;

-- May the caller write / remove this file? Used by the storage policies below.
create or replace function public.storage_may(p_bucket text, p_name text, p_op text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.staff_author();
begin
  if me is null then return false; end if;
  if p_bucket = 'avatars' then
    if p_name like me::text || '/%' then return true; end if;
    return p_op = 'delete' and public.has_cap('staff.manage');
  elsif p_bucket = 'media' then
    if p_op = 'insert' then return public.has_cap('content.edit') and p_name like me::text || '/%'; end if;
    -- a file is removed only after its entry was taken out of the library (media_remove refuses while it is in use)
    return p_op = 'delete' and public.has_cap('content.edit') and not exists (select 1 from public.media_items m where m.path = 'media/' || p_name)
      and (p_name like me::text || '/%' or public.has_cap('content.publish'));
  end if;
  return false;
end $$;
drop policy if exists rasco_files_insert on storage.objects;
create policy rasco_files_insert on storage.objects for insert to authenticated with check (bucket_id in ('avatars', 'media') and public.storage_may(bucket_id, name, 'insert'));
drop policy if exists rasco_files_delete on storage.objects;
create policy rasco_files_delete on storage.objects for delete to authenticated using (bucket_id in ('avatars', 'media') and public.storage_may(bucket_id, name, 'delete'));
drop policy if exists rasco_files_select on storage.objects;
create policy rasco_files_select on storage.objects for select to authenticated using (bucket_id in ('avatars', 'media') and public.staff_author() is not null);

create or replace function public.media_add(p_path text, p_title text, p_alt text, p_credit text, p_width integer, p_height integer, p_bytes integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.staff_author(); v uuid;
begin
  perform public.require_cap('content.edit');
  if p_path not like 'media/' || me::text || '/%' then raise exception 'permission denied: folder' using errcode = '42501'; end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'media' and 'media/' || o.name = p_path) then raise exception 'file not found'; end if;
  insert into public.media_items (path, title, alt, credit, width, height, bytes, uploaded_by)
    values (p_path, trim(p_title), nullif(trim(p_alt), ''), nullif(trim(p_credit), ''), p_width, p_height, p_bytes, me) returning id into v;
  perform public.audit('media.add', 'media', v::text, jsonb_build_object('path', p_path));
  return v;
end $$;
create or replace function public.media_update(p_id uuid, p_title text, p_alt text, p_credit text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_cap('content.edit');
  update public.media_items set title = trim(p_title), alt = nullif(trim(p_alt), ''), credit = nullif(trim(p_credit), ''), updated_at = now() where id = p_id;
  if not found then raise exception 'not found'; end if;
  perform public.audit('media.update', 'media', p_id::text);
end $$;
create or replace function public.media_remove(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.staff_author(); m public.media_items;
begin
  perform public.require_cap('content.edit');
  select * into m from public.media_items where id = p_id;
  if not found then raise exception 'not found'; end if;
  if m.uploaded_by <> me then perform public.require_cap('content.publish'); end if;
  if public.media_uses(m.path) > 0 then raise exception 'media in use'; end if;
  delete from public.media_items where id = p_id;
  perform public.audit('media.remove', 'media', p_id::text, jsonb_build_object('path', m.path));
  return m.path;
end $$;

-- ------------------------------------------------------------------ 4. entries kept by the staff
create table if not exists public.site_entries (
  kind text not null check (kind in ('link', 'status', 'incident', 'teaser', 'archive')),
  id text not null check (id ~ '^[a-z0-9][a-z0-9_-]{0,59}$'),
  data jsonb not null,
  visible boolean not null default false,
  sort integer not null default 0,
  version integer not null default 1,
  updated_by uuid references public.public_author_profiles (author_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (kind, id)
);
alter table public.site_entries enable row level security;
revoke all on public.site_entries from anon, authenticated;

-- text helper: a string of 1..max characters (or absent when optional)
create or replace function public.entry_text(d jsonb, k text, p_max integer, p_required boolean) returns boolean
language sql immutable set search_path = '' as $$
  select case when d -> k is null or d -> k = 'null'::jsonb or d ->> k = '' then not p_required
              else jsonb_typeof(d -> k) = 'string' and char_length(d ->> k) <= p_max end
$$;
create or replace function public.entry_valid(p_kind text, p_id text, d jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare allowed text[]; k text;
begin
  if jsonb_typeof(d) <> 'object' then return false; end if;
  allowed := case p_kind
    when 'link' then array['value']
    when 'status' then array['state', 'note', 'note_en', 'players_url']
    when 'incident' then array['title', 'title_en', 'body', 'body_en', 'state', 'target', 'started', 'resolved']
    when 'teaser' then array['title', 'title_en', 'text', 'text_en', 'image', 'reveal']
    when 'archive' then array['title', 'title_en', 'text', 'text_en', 'year', 'project', 'type', 'image', 'file', 'credit'] end;
  for k in select jsonb_object_keys(d) loop if not k = any (allowed) then return false; end if; end loop;
  if (d ? 'image') and coalesce(d ->> 'image', '') <> '' and d ->> 'image' !~ '^media/[a-z0-9/_-]+\.(webp|png|jpg|gif)$' then return false; end if;
  if (d ? 'file') and coalesce(d ->> 'file', '') <> '' and d ->> 'file' !~ '^media/[a-z0-9/_-]+\.(webp|png|jpg|gif|pdf)$' then return false; end if;
  case p_kind
    when 'link' then
      if p_id not in ('email', 'contact-form', 'feedback-form', 'donate', 'security-form') or not public.entry_text(d, 'value', 300, true) then return false; end if;
      if p_id = 'email' then return d ->> 'value' ~ '^[^\s@"<>]+@[^\s@"<>]+\.[^\s@"<>]+$'; end if;
      return d ->> 'value' ~ '^https://[^\s"<>]+$' and not (p_id = 'donate' and d ->> 'value' ~* '^https://([^/]*\.)?esyverse\.com(/|$)');
    when 'status' then
      return coalesce(d ->> 'state', '') in ('operational', 'degraded', 'maintenance', 'down', 'closed')
        and public.entry_text(d, 'note', 300, false) and public.entry_text(d, 'note_en', 300, false);
    when 'incident' then
      return public.entry_text(d, 'title', 120, true) and public.entry_text(d, 'title_en', 120, false) and public.entry_text(d, 'body', 4000, true)
        and public.entry_text(d, 'body_en', 4000, false) and coalesce(d ->> 'state', '') in ('investigating', 'monitoring', 'resolved')
        and public.entry_text(d, 'target', 60, false) and coalesce(d ->> 'started', '') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}'
        and (coalesce(d ->> 'resolved', '') = '' or d ->> 'resolved' ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}');
    when 'teaser' then
      return public.entry_text(d, 'title', 80, true) and public.entry_text(d, 'title_en', 80, false) and public.entry_text(d, 'text', 600, true)
        and public.entry_text(d, 'text_en', 600, false) and (coalesce(d ->> 'reveal', '') = '' or d ->> 'reveal' ~ '^\d{4}-\d{2}(-\d{2})?$');
    when 'archive' then
      return public.entry_text(d, 'title', 120, true) and public.entry_text(d, 'title_en', 120, false) and public.entry_text(d, 'text', 4000, false)
        and public.entry_text(d, 'text_en', 4000, false) and coalesce(d ->> 'year', '') ~ '^\d{4}$' and public.entry_text(d, 'project', 60, false)
        and coalesce(d ->> 'type', '') in ('site', 'document', 'image', 'logo', 'other') and public.entry_text(d, 'credit', 200, false);
  end case;
  return false;
end $$;
create or replace function public.entry_cap(p_kind text) returns text
language sql immutable set search_path = '' as $$ select case when p_kind = 'link' then 'config.manage' else 'content.publish' end $$;

create or replace function public.entry_save(p_kind text, p_id text, p_data jsonb, p_visible boolean, p_sort integer default 0, p_expected_version integer default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.require_cap(public.entry_cap(p_kind)); me uuid := public.staff_author(); e public.site_entries;
begin
  if not public.entry_valid(p_kind, p_id, p_data) then raise exception 'invalid entry' using errcode = '22023'; end if;
  select * into e from public.site_entries where kind = p_kind and id = p_id for update;
  if found then
    if p_expected_version is distinct from e.version then raise exception 'version conflict' using errcode = '40001'; end if;
    update public.site_entries set data = p_data, visible = p_visible, sort = coalesce(p_sort, 0), version = version + 1, updated_by = me, updated_at = now()
      where kind = p_kind and id = p_id returning * into e;
  else
    insert into public.site_entries (kind, id, data, visible, sort, updated_by) values (p_kind, p_id, p_data, p_visible, coalesce(p_sort, 0), me) returning * into e;
  end if;
  -- the previous content stays in the record of actions
  perform public.audit('entry.save', p_kind, p_id, jsonb_build_object('version', e.version, 'visible', e.visible, 'data', p_data));
  return e.version;
end $$;
create or replace function public.entry_list(p_kind text) returns table (id text, data jsonb, visible boolean, sort integer, version integer, updated_by text, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_cap(public.entry_cap(p_kind));
  return query select e.id, e.data, e.visible, e.sort, e.version, p.display_name, e.updated_at from public.site_entries e
    left join public.public_author_profiles p on p.author_id = e.updated_by where e.kind = p_kind order by e.sort, e.created_at desc;
end $$;
-- only what is already hidden can be deleted; its content remains in the record of actions
create or replace function public.entry_delete(p_kind text, p_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare d jsonb;
begin
  perform public.require_cap(public.entry_cap(p_kind));
  delete from public.site_entries where kind = p_kind and id = p_id and not visible returning data into d;
  if not found then raise exception 'hide it first'; end if;
  perform public.audit('entry.delete', p_kind, p_id, jsonb_build_object('data', d));
end $$;
create or replace view public.public_site_entries with (security_barrier = true) as
  select kind, id, data, sort, updated_at from public.site_entries where visible;

-- where a file is used: blog posts, articles and their translations, entries
create or replace function public.media_uses(p_path text) returns integer
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.blog_posts where position(p_path in body_md) > 0)::integer
       + (select count(*) from public.content_translations where position(p_path in body_md) > 0 or position(p_path in coalesce(blocks::text, '')) > 0)::integer
       + (select count(*) from public.site_entries where position(p_path in data::text) > 0)::integer
$$;

create or replace function public.media_list() returns table (id uuid, path text, title text, alt text, credit text, width integer, height integer, bytes integer,
  uploaded_by text, mine boolean, uses integer, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.staff_author();
begin
  perform public.require_cap('content.edit');
  return query select m.id, m.path, m.title, m.alt, m.credit, m.width, m.height, m.bytes, p.display_name, m.uploaded_by = me, public.media_uses(m.path), m.created_at
    from public.media_items m left join public.public_author_profiles p on p.author_id = m.uploaded_by order by m.created_at desc limit 1000;
end $$;

-- ------------------------------------------------------------------ 5. interface texts corrected by translators
create table if not exists public.ui_texts (
  locale text not null check (locale in ('en', 'ja', 'bn', 'es', 'fr', 'de', 'pt', 'ru', 'ar', 'hi', 'ko', 'zh-Hans', 'zh-Hant', 'id', 'am')),
  key text not null check (key ~ '^[A-Za-z0-9_.-]{1,80}$'),
  value text not null check (char_length(value) between 1 and 2000),
  updated_by uuid references public.public_author_profiles (author_id),
  updated_at timestamptz not null default now(),
  primary key (locale, key)
);
alter table public.ui_texts enable row level security;
revoke all on public.ui_texts from anon, authenticated;
create or replace view public.public_ui_texts with (security_barrier = true) as select locale, key, value from public.ui_texts;
-- empty value = back to the text built into the site
create or replace function public.set_ui_text(p_locale text, p_key text, p_value text) returns void
language plpgsql security definer set search_path = '' as $$
declare old text;
begin
  perform public.require_cap('translation.edit');
  select value into old from public.ui_texts where locale = p_locale and key = p_key;
  if nullif(trim(p_value), '') is null then delete from public.ui_texts where locale = p_locale and key = p_key;
  else
    insert into public.ui_texts (locale, key, value, updated_by) values (p_locale, p_key, trim(p_value), public.staff_author())
      on conflict (locale, key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  end if;
  perform public.audit('ui_text.set', 'ui_text', p_locale || ':' || p_key, jsonb_build_object('from', old, 'to', nullif(trim(p_value), '')));
end $$;

-- ------------------------------------------------------------------ 6. community links that are closed
create table if not exists public.closed_community_links (
  key text primary key check (key ~ '^(team|game:[a-z0-9-]+)$'),
  closed_at timestamptz not null default now()
);
alter table public.closed_community_links enable row level security;
revoke all on public.closed_community_links from anon, authenticated;
create or replace view public.public_closed_links with (security_barrier = true) as select key from public.closed_community_links;
-- closing also takes a published link down; reopening does not publish anything by itself
create or replace function public.set_community_closed(p_key text, p_closed boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_cap('config.manage');
  if p_closed then
    insert into public.closed_community_links (key) values (p_key) on conflict (key) do nothing;
    update public.public_community_links set published = false, updated_at = now() where key = p_key;
  else
    delete from public.closed_community_links where key = p_key;
  end if;
  perform public.audit('community.closed', 'community', p_key, jsonb_build_object('closed', p_closed));
end $$;
-- owner decision 2026-12-30: the Discord of ALMAZ ONLINE is closed (not repeated once the staff changed this state themselves)
insert into public.closed_community_links (key) select 'game:almaz-online'
  where not exists (select 1 from public.audit_events a where a.action = 'community.closed' and a.entity_id = 'game:almaz-online') on conflict (key) do nothing;
update public.public_community_links set published = false, updated_at = now() where key = 'game:almaz-online' and published
  and exists (select 1 from public.closed_community_links c where c.key = 'game:almaz-online');

-- ------------------------------------------------------------------ rights
grant select on public.public_authors, public.public_blogs, public.published_blog_posts, public.public_site_entries, public.public_ui_texts,
  public.public_closed_links to anon, authenticated;
revoke all on function public.keep_name_history(), public.set_my_links(jsonb), public.set_my_picture(text, text), public.manage_author(uuid, text, text, boolean),
  public.name_history(uuid), public.staff_directory(), public.storage_may(text, text, text), public.media_uses(text),
  public.media_add(text, text, text, text, integer, integer, integer), public.media_update(uuid, text, text, text), public.media_remove(uuid), public.media_list(),
  public.entry_text(jsonb, text, integer, boolean), public.entry_valid(text, text, jsonb), public.entry_cap(text),
  public.entry_save(text, text, jsonb, boolean, integer, integer), public.entry_list(text), public.entry_delete(text, text),
  public.set_ui_text(text, text, text), public.set_community_closed(text, boolean) from public, anon, authenticated;
grant execute on function public.set_my_links(jsonb), public.set_my_picture(text, text), public.manage_author(uuid, text, text, boolean),
  public.name_history(uuid), public.staff_directory(), public.storage_may(text, text, text),
  public.media_add(text, text, text, text, integer, integer, integer), public.media_update(uuid, text, text, text), public.media_remove(uuid), public.media_list(),
  public.entry_save(text, text, jsonb, boolean, integer, integer), public.entry_list(text), public.entry_delete(text, text),
  public.set_ui_text(text, text, text), public.set_community_closed(text, boolean) to authenticated;
