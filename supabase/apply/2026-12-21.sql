-- One paste for the Supabase SQL editor (Dashboard → SQL Editor → New query → paste → Run).
-- = the three migrations of 2026-12-20/21 in order. Safe to run more than once.

-- ===== supabase/migrations/20261220000100_milo_access_removed.sql
-- 2026-12-20 owner decision: Milo is no longer Co-Founder. Remove every access now; the owner turns the account into
-- a general staff account later from /admin → スタッフ (role and status are changed there, with the usual audit).
--  * role CO_FOUNDER → EDITOR (a non-privileged staff role), status → SUSPENDED (SUSPENDED = no capability at all,
--    see effective_caps / has_cap), individual extra permissions cleared, public title → スタッフ.
--  * every open login session of the account is ended (refresh tokens stop working).
--  * a no-op when no such account exists (e.g. Milo was never invited); safe to run more than once.
--  * HITA (new Co-Founder) has no GitHub account; HITA is invited as CO_FOUNDER from /admin (docs/HITA.md).
do $$
declare r record;
begin
  for r in
    select s.user_id, s.role, s.status
      from public.staff_accounts s left join public.public_author_profiles p on p.author_id = s.author_id
     -- Milo by name, or any Co-Founder account that is not HITA's (before today every Co-Founder account was Milo's;
     -- HITA is invited after this runs, so HITA cannot be caught here)
     where (lower(coalesce(p.display_name, '')) like '%milo%' or (s.role = 'CO_FOUNDER' and lower(trim(coalesce(p.display_name, ''))) <> 'hita'))
       and (s.role = 'CO_FOUNDER' or s.status <> 'SUSPENDED')
       -- once only: never undo what the owner decided afterwards (e.g. reactivating the account as staff)
       and not exists (select 1 from public.audit_events e where e.action = 'staff.access_removed' and e.entity_id = s.user_id::text)
  loop
    update public.staff_accounts
       set role = 'EDITOR', status = 'SUSPENDED', extra_caps = '{}', status_changed_at = now(), updated_at = now()
     where user_id = r.user_id;
    update public.public_author_profiles p set title_label = 'スタッフ', updated_at = now()
      from public.staff_accounts s where s.user_id = r.user_id and p.author_id = s.author_id;
    if to_regclass('auth.sessions') is not null then
      execute 'delete from auth.sessions where user_id = $1' using r.user_id;
    end if;
    if to_regclass('auth.refresh_tokens') is not null then
      execute 'delete from auth.refresh_tokens where user_id = $1::text' using r.user_id;
    end if;
    insert into public.audit_events (actor_id, action, entity, entity_id, meta)
    values (null, 'staff.access_removed', 'staff', r.user_id::text,
            jsonb_build_object('from_role', r.role, 'to_role', 'EDITOR', 'from_status', r.status, 'to_status', 'SUSPENDED',
                               'reason', 'owner decision 2026-12-20: Milo no longer Co-Founder'));
  end loop;
end $$;

-- ===== supabase/migrations/20261220000200_blogs.sql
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

-- ===== supabase/migrations/20261221000100_reactions_views.sql
-- 2026-12-21: reactions without an account (REV.05 Q144, Q307) and privacy-first view counts (Q306).
--
-- Reactions: four fixed reactions on a news article or a blog post. Like interest votes, the visitor gets an anonymous
-- Supabase identity on first use (Authentication → Sign In / Providers → "Allow anonymous sign-ins"); one row per
-- target + identity + reaction; at most 60 changes an hour per identity (rate limit); only totals are public.
--
-- View counts: a counter per page and day. No IP address, cookie, user id or user agent is stored — the browser
-- counts a page at most once per tab session and not at all with Do Not Track / Global Privacy Control. Only real
-- page paths of the public sections are accepted, and one page cannot gain more than 20 000 views a day.

create table if not exists public.content_reactions (
  target_kind text not null check (target_kind in ('news', 'blog')),
  target_id text not null check (char_length(target_id) between 1 and 200),
  voter_id uuid not null,
  reaction text not null check (reaction in ('like', 'cheer', 'excited', 'wow')),
  created_at timestamptz not null default now(),
  primary key (target_kind, target_id, voter_id, reaction)
);
create table if not exists public.reaction_events (               -- rate limiting only; pruned after a day
  voter_id uuid not null,
  at timestamptz not null default now()
);
create index if not exists reaction_events_voter on public.reaction_events (voter_id, at);

alter table public.content_reactions enable row level security;
alter table public.reaction_events enable row level security;
revoke all on public.content_reactions, public.reaction_events from anon, authenticated;

create or replace function public.reaction_summary(p_kind text, p_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'counts', jsonb_build_object(
      'like', (select count(*) from public.content_reactions where target_kind = p_kind and target_id = p_id and reaction = 'like'),
      'cheer', (select count(*) from public.content_reactions where target_kind = p_kind and target_id = p_id and reaction = 'cheer'),
      'excited', (select count(*) from public.content_reactions where target_kind = p_kind and target_id = p_id and reaction = 'excited'),
      'wow', (select count(*) from public.content_reactions where target_kind = p_kind and target_id = p_id and reaction = 'wow')),
    'mine', coalesce((select jsonb_agg(reaction order by reaction) from public.content_reactions
                       where target_kind = p_kind and target_id = p_id and voter_id = auth.uid()), '[]'::jsonb))
$$;

-- Turn one reaction on or off for the calling identity. Returns the new summary.
create or replace function public.set_reaction(p_kind text, p_id text, p_reaction text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'sign-in required' using errcode = '42501'; end if;
  if p_kind not in ('news', 'blog') or p_reaction not in ('like', 'cheer', 'excited', 'wow')
     or p_id is null or char_length(p_id) not between 1 and 200 then raise exception 'invalid reaction'; end if;
  if (select count(*) from public.reaction_events where voter_id = me and at > now() - interval '1 hour') >= 60 then
    raise exception 'rate limited' using errcode = '54000';
  end if;
  insert into public.reaction_events (voter_id) values (me);
  delete from public.reaction_events where at < now() - interval '1 day';
  if p_on then
    insert into public.content_reactions (target_kind, target_id, voter_id, reaction) values (p_kind, p_id, me, p_reaction)
    on conflict do nothing;
  else
    delete from public.content_reactions where target_kind = p_kind and target_id = p_id and voter_id = me and reaction = p_reaction;
  end if;
  return public.reaction_summary(p_kind, p_id);
end $$;

create table if not exists public.page_views_daily (
  path text not null check (char_length(path) between 1 and 200),
  day date not null,
  views integer not null default 0 check (views >= 0),
  primary key (path, day)
);
alter table public.page_views_daily enable row level security;
revoke all on public.page_views_daily from anon, authenticated;

-- Count one view. Anyone may call it; nothing about the caller is stored.
create or replace function public.record_view(p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare d date := (now() at time zone 'Asia/Tokyo')::date;
begin
  if p_path is null or char_length(p_path) > 200
     or p_path !~ '^/(news|blog|games|wiki|updates)(/[a-z0-9][a-z0-9._-]*){0,2}$' then return; end if;
  insert into public.page_views_daily (path, day, views) values (p_path, d, 1)
  on conflict (path, day) do update set views = public.page_views_daily.views + 1
  where public.page_views_daily.views < 20000;
end $$;

create or replace function public.view_count(p_path text) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(views), 0) from public.page_views_daily where path = p_path
$$;

-- Staff overview (needs audit.read): most viewed pages for the last N days.
create or replace function public.view_stats(p_days integer default 30) returns table (path text, views bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_cap('audit.read') then raise exception 'permission denied' using errcode = '42501'; end if;
  return query select v.path, sum(v.views)::bigint from public.page_views_daily v
    where v.day > (now() at time zone 'Asia/Tokyo')::date - greatest(1, least(p_days, 3650))
    group by v.path order by 2 desc, 1 limit 200;
end $$;

revoke all on function public.reaction_summary(text, text), public.set_reaction(text, text, text, boolean),
  public.record_view(text), public.view_count(text), public.view_stats(integer) from public;
grant execute on function public.reaction_summary(text, text), public.record_view(text), public.view_count(text) to anon, authenticated;
grant execute on function public.set_reaction(text, text, text, boolean), public.view_stats(integer) to authenticated;

-- ------------------------------------------------------------------ emergency stop per feature (Q310)
-- An owner or co-founder (config.manage) can switch one public feature off without touching the rest of the site.
-- The site reads the public list; a feature missing from it, or a read that fails, means "on" (fail-open for display,
-- while the database functions of a stopped feature refuse writes — fail-closed where it matters).
create table if not exists public.feature_switches (
  feature text primary key check (feature in ('votes', 'reactions', 'views', 'blog', 'support')),
  enabled boolean not null default true,
  reason text check (reason is null or char_length(reason) <= 200),
  updated_at timestamptz not null default now()
);
insert into public.feature_switches (feature) values ('votes'), ('reactions'), ('views'), ('blog'), ('support') on conflict do nothing;
alter table public.feature_switches enable row level security;
revoke all on public.feature_switches from anon, authenticated;
create or replace view public.public_feature_switches with (security_barrier) as
  select feature, enabled, reason, updated_at from public.feature_switches;
grant select on public.public_feature_switches to anon, authenticated;

create or replace function public.feature_on(p_feature text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select enabled from public.feature_switches where feature = p_feature), true)
$$;

create or replace function public.set_feature_switch(p_feature text, p_enabled boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_cap('config.manage');
  update public.feature_switches set enabled = p_enabled, reason = nullif(trim(p_reason), ''), updated_at = now() where feature = p_feature;
  if not found then raise exception 'unknown feature %', p_feature; end if;
  perform public.audit('feature.switch', 'feature', p_feature, jsonb_build_object('enabled', p_enabled, 'reason', p_reason));
end $$;
revoke all on function public.feature_on(text), public.set_feature_switch(text, boolean, text) from public;
grant execute on function public.feature_on(text) to anon, authenticated;
grant execute on function public.set_feature_switch(text, boolean, text) to authenticated;

-- writes of a stopped feature are refused by the database itself
create or replace function public.feature_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not public.feature_on(tg_argv[0]) then raise exception 'feature stopped: %', tg_argv[0] using errcode = '55000'; end if;
  return coalesce(new, old);
end $$;
drop trigger if exists stop_votes on public.game_interest_votes;
create trigger stop_votes before insert or update or delete on public.game_interest_votes for each row execute function public.feature_guard('votes');
drop trigger if exists stop_reactions on public.content_reactions;
create trigger stop_reactions before insert or update or delete on public.content_reactions for each row execute function public.feature_guard('reactions');
drop trigger if exists stop_views on public.page_views_daily;
create trigger stop_views before insert or update on public.page_views_daily for each row execute function public.feature_guard('views');
drop trigger if exists stop_support on public.support_tickets;
create trigger stop_support before insert on public.support_tickets for each row execute function public.feature_guard('support');
-- blog: published posts are hidden from the public while stopped (staff can still write drafts)
create or replace view public.published_blog_posts with (security_barrier) as
  select p.id, p.blog_id, p.slug, p.title, p.body_md, p.tags, p.mood, p.published_at, p.updated_at, p.author_snapshot
    from public.blog_posts p
   where p.status = 'published' and p.published_at <= now() and public.feature_on('blog');

-- ================= 20261224000100_games_lineup.sql
-- 2026-12-24 game lineup: MODE CITY titles removed; MERIDIAN added (ALMAZ stays, on hold in the catalogue).
-- Idempotent: safe to run more than once.
delete from public.game_interest_votes where game_id in ('mode-city-wars', 'mode-city-rp');
delete from public.games where id in ('mode-city-wars', 'mode-city-rp');
insert into public.games (id, name, release_date, gameplay_media_available)
  values ('meridian-blue-christmas', 'MERIDIAN: BLUE CHRISTMAS', null, true)
  on conflict (id) do nothing;

-- ================= 20261230000100_demesne_online_wars.sql
-- 2026-12-30: DEMESNE ONLINE WARS joins the lineup, so its page can count interest votes.
-- MODE CITY RP comes back in the catalogue only, as a stopped project: it takes no votes and needs no row here.
-- Idempotent: safe to run more than once.
insert into public.games (id, name, release_date, gameplay_media_available)
  values ('demesne-online-wars', 'DEMESNE ONLINE WARS', null, true)
  on conflict (id) do nothing;
