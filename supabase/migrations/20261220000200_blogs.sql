-- 2026-12-20 owner request: dedicated blogs — one shared blog for administrators (team) and one personal blog for
-- each founder (Cartoon, HITA). Separate from news/wiki on purpose: personal, self-published, kept forever.
--  * team blog: anyone allowed to publish content (OWNER / CO_FOUNDER / ADMINISTRATOR, with MFA) can write.
--  * personal blog: only its owner. The owner is bound on first write: the account whose role is the blog's
--    owner_role (OWNER for Cartoon, CO_FOUNDER for HITA) and whose public display name is the blog's owner_name.
--    After that only that author profile can write, whatever names change later.
--  * posts are never deleted: they can be hidden, and every saved version stays in blog_post_revisions.
--  * a post with a future published_at stays hidden until then (scheduled post).
--  * clients never touch the tables; everything goes through security definer functions and two read-only views.

create table if not exists public.blogs (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]{0,39}$'),
  kind text not null check (kind in ('team', 'personal')),
  title text not null check (char_length(title) between 1 and 80),
  title_en text check (title_en is null or char_length(title_en) <= 80),
  description text check (description is null or char_length(description) <= 300),
  description_en text check (description_en is null or char_length(description_en) <= 300),
  owner_name text,
  owner_role public.staff_role,
  owner_author_id uuid references public.public_author_profiles (author_id),
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  check (kind = 'team' or (owner_name is not null and owner_role is not null))
);
insert into public.blogs (id, kind, title, title_en, description, description_en, owner_name, owner_role, sort) values
  ('team', 'team', 'TEAM RASCO 開発ブログ', 'TEAM RASCO Dev Blog',
   '運営・開発スタッフ（管理者）の共同ブログ。開発の様子、作業の記録、考えていること。',
   'The shared blog of the TEAM RASCO staff: what we are building, how it goes, what we think about.', null, null, 0),
  ('cartoon', 'personal', 'Cartoon のブログ', 'Cartoon''s blog',
   'Founder・Cartoon の個人ブログ。開発の葛藤から日々のことまで。', 'Personal blog of Cartoon, founder of TEAM RASCO.', 'Cartoon', 'OWNER', 1),
  ('hita', 'personal', 'HITA のブログ', 'HITA''s blog',
   'Co-Founder・HITA の個人ブログ。', 'Personal blog of HITA, co-founder of TEAM RASCO.', 'HITA', 'CO_FOUNDER', 2)
on conflict (id) do nothing;

create table if not exists public.blog_posts (
  id uuid primary key default gen_random_uuid(),
  blog_id text not null references public.blogs (id),
  slug text not null check (slug ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  title text not null check (char_length(title) between 1 and 160),
  body_md text not null default '' check (char_length(body_md) <= 100000),
  tags text[] not null default '{}' check (coalesce(array_length(tags, 1), 0) <= 12),
  mood text check (mood is null or char_length(mood) <= 40),
  status text not null default 'draft' check (status in ('draft', 'published', 'hidden')),
  version integer not null default 1,
  author_id uuid not null references public.public_author_profiles (author_id),
  author_snapshot jsonb,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  unique (blog_id, slug)
);
create index if not exists blog_posts_public on public.blog_posts (blog_id, status, published_at desc);

create table if not exists public.blog_post_revisions (
  id bigint generated always as identity primary key,
  post_id uuid not null references public.blog_posts (id),
  version integer not null,
  title text not null,
  body_md text not null,
  tags text[] not null,
  mood text,
  edited_by uuid references public.public_author_profiles (author_id),
  at timestamptz not null default now()
);
create index if not exists blog_post_revisions_post on public.blog_post_revisions (post_id, version desc);

alter table public.blogs enable row level security;
alter table public.blog_posts enable row level security;
alter table public.blog_post_revisions enable row level security;
revoke all on public.blogs, public.blog_posts, public.blog_post_revisions from anon, authenticated;

-- May the signed-in staff member write to this blog right now? (also binds a personal blog to its owner)
create or replace function public.blog_can_write(p_blog text, p_bind boolean default false) returns boolean
language plpgsql security definer set search_path = '' as $$
declare b public.blogs; s public.staff_accounts; nm text;
begin
  if auth.uid() is null then return false; end if;
  select * into b from public.blogs where id = p_blog;
  if not found then return false; end if;
  if b.kind = 'team' then return public.has_cap('content.publish'); end if;
  if not public.has_cap('content.edit') then return false; end if;      -- ACTIVE, not expired, MFA for privileged roles
  select * into s from public.staff_accounts where user_id = auth.uid();
  if b.owner_author_id is not null then return b.owner_author_id = s.author_id; end if;
  select display_name into nm from public.public_author_profiles where author_id = s.author_id;
  -- the owner by role: by display name, or — when the name differs (e.g. the owner shows as "Admin Onto") — as the
  -- only active account with that role
  if s.role = b.owner_role and (lower(trim(coalesce(nm, ''))) = lower(b.owner_name)
      or (select count(*) from public.staff_accounts x where x.role = b.owner_role and x.status = 'ACTIVE') = 1) then
    if p_bind then
      update public.blogs set owner_author_id = s.author_id where id = p_blog and owner_author_id is null;
      perform public.audit('blog.bind_owner', 'blog', p_blog, jsonb_build_object('author_id', s.author_id));
    end if;
    return true;
  end if;
  return false;
end $$;

create or replace function public.blog_writable() returns table (id text, kind text, title text)
language sql stable security definer set search_path = '' as $$
  select b.id, b.kind, b.title from public.blogs b where public.blog_can_write(b.id) order by b.sort, b.id
$$;

-- Create (p_id null) or edit a post. Edits need the version the editor started from (conflict protection).
create or replace function public.blog_save(p_id uuid, p_expected_version integer, p_blog text, p_slug text, p_title text,
  p_body_md text, p_tags text[], p_mood text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.actor_author_id(); p public.blog_posts; v_tags text[];
begin
  select coalesce(array_agg(distinct lower(trim(x))) filter (where trim(x) <> ''), '{}') into v_tags from unnest(coalesce(p_tags, '{}')) x;
  if exists (select 1 from unnest(v_tags) x where char_length(x) > 30) then raise exception 'tag too long'; end if;
  if p_id is null then
    if not public.blog_can_write(p_blog, true) then raise exception 'permission denied: blog %', p_blog using errcode = '42501'; end if;
    insert into public.blog_posts (blog_id, slug, title, body_md, tags, mood, author_id, created_by)
      values (p_blog, p_slug, p_title, coalesce(p_body_md, ''), v_tags, nullif(trim(p_mood), ''), me, auth.uid()) returning * into p;
    perform public.audit('blog.create', 'blog_post', p.id::text, jsonb_build_object('blog', p_blog));
  else
    select * into p from public.blog_posts where id = p_id for update;
    if not found then raise exception 'not found'; end if;
    if not public.blog_can_write(p.blog_id, true) then raise exception 'permission denied: blog %', p.blog_id using errcode = '42501'; end if;
    if p.version <> p_expected_version then raise exception 'version conflict' using errcode = '40001'; end if;
    update public.blog_posts set slug = p_slug, title = p_title, body_md = coalesce(p_body_md, ''), tags = v_tags, mood = nullif(trim(p_mood), ''),
           version = version + 1, updated_at = now(),
           author_snapshot = case when status = 'published' then public.author_snapshot(author_id) else author_snapshot end
     where id = p_id returning * into p;
    perform public.audit('blog.update', 'blog_post', p.id::text, jsonb_build_object('version', p.version));
  end if;
  insert into public.blog_post_revisions (post_id, version, title, body_md, tags, mood, edited_by)
    values (p.id, p.version, p.title, p.body_md, p.tags, p.mood, me);
  return jsonb_build_object('id', p.id, 'version', p.version);
end $$;

-- publish (optionally at a future time) / hide / back to draft. Never deletes.
create or replace function public.blog_set_status(p_id uuid, p_expected_version integer, p_status text, p_published_at timestamptz default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare p public.blog_posts;
begin
  if p_status not in ('draft', 'published', 'hidden') then raise exception 'invalid status'; end if;
  select * into p from public.blog_posts where id = p_id for update;
  if not found then raise exception 'not found'; end if;
  if not public.blog_can_write(p.blog_id, true) then raise exception 'permission denied: blog %', p.blog_id using errcode = '42501'; end if;
  if p.version <> p_expected_version then raise exception 'version conflict' using errcode = '40001'; end if;
  update public.blog_posts set status = p_status, version = version + 1, updated_at = now(),
         published_at = case when p_status = 'published' then coalesce(p_published_at, published_at, now()) else published_at end,
         author_snapshot = case when p_status = 'published' then public.author_snapshot(author_id) else author_snapshot end
   where id = p_id returning * into p;
  perform public.audit('blog.status', 'blog_post', p_id::text, jsonb_build_object('to', p_status, 'at', p.published_at));
  return p.version;
end $$;

create or replace function public.blog_list_mine() returns table (id uuid, blog_id text, slug text, title text, status text,
  version integer, tags text[], updated_at timestamptz, published_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select p.id, p.blog_id, p.slug, p.title, p.status, p.version, p.tags, p.updated_at, p.published_at
    from public.blog_posts p where public.blog_can_write(p.blog_id) order by coalesce(p.published_at, p.updated_at) desc limit 2000
$$;

create or replace function public.blog_get(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p public.blog_posts;
begin
  select * into p from public.blog_posts where id = p_id;
  if not found or not public.blog_can_write(p.blog_id) then raise exception 'permission denied' using errcode = '42501'; end if;
  return jsonb_build_object('post', to_jsonb(p) - 'created_by',
    'revisions', coalesce((select jsonb_agg(jsonb_build_object('version', r.version, 'title', r.title, 'at', r.at) order by r.version desc)
                           from public.blog_post_revisions r where r.post_id = p_id), '[]'::jsonb));
end $$;

create or replace function public.blog_get_revision(p_id uuid, p_version integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p public.blog_posts; r public.blog_post_revisions;
begin
  select * into p from public.blog_posts where id = p_id;
  if not found or not public.blog_can_write(p.blog_id) then raise exception 'permission denied' using errcode = '42501'; end if;
  select * into r from public.blog_post_revisions where post_id = p_id and version = p_version;
  if not found then raise exception 'not found'; end if;
  return jsonb_build_object('version', r.version, 'title', r.title, 'body_md', r.body_md, 'tags', r.tags, 'mood', r.mood, 'at', r.at);
end $$;

-- public, read-only
create or replace view public.public_blogs with (security_barrier = true) as
  select id, kind, title, title_en, description, description_en, sort from public.blogs;
create or replace view public.published_blog_posts with (security_barrier = true) as
  select p.id, p.blog_id, p.slug, p.title, p.body_md, p.tags, p.mood, p.published_at, p.updated_at, p.author_snapshot
    from public.blog_posts p
   where p.status = 'published' and p.published_at is not null and p.published_at <= now();

grant select on public.public_blogs, public.published_blog_posts to anon, authenticated;
revoke execute on function public.blog_can_write(text, boolean), public.blog_writable(), public.blog_save(uuid, integer, text, text, text, text, text[], text),
  public.blog_set_status(uuid, integer, text, timestamptz), public.blog_list_mine(), public.blog_get(uuid), public.blog_get_revision(uuid, integer)
  from public, anon;
grant execute on function public.blog_writable(), public.blog_save(uuid, integer, text, text, text, text, text[], text),
  public.blog_set_status(uuid, integer, text, timestamptz), public.blog_list_mine(), public.blog_get(uuid), public.blog_get_revision(uuid, integer)
  to authenticated;
