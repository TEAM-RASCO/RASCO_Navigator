-- RASCO Navigator core schema (REV. FINALIZATION-01)
-- Staff accounts & capabilities, public author profiles, CMS (news / wiki) with workflow, revisions and translations,
-- interest votes, support / feedback tickets with dual-recipient delivery tracking, community links, audit log.
--
-- Security model
--   * RLS is enabled on every table; the default is deny.
--   * anon / authenticated get SELECT only on published public data (and their own vote row).
--   * Every mutation goes through a SECURITY DEFINER function that binds the actor to auth.uid(), re-checks the
--     actor's ACTIVE status and capability, and writes an audit event. Clients never write tables directly and
--     never pass an actor id.
--   * Support tickets are inserted only by the support-submit Edge Function (service_role), never from the browser.
--   * Privileged roles (OWNER, CO_FOUNDER, ADMINISTRATOR) need an MFA session (aal2) for any capability.
-- Non-destructive: creates objects only. No seed users, no real e-mail addresses.

begin;

-- ------------------------------------------------------------------ types
create type public.staff_role as enum ('OWNER', 'CO_FOUNDER', 'ADMINISTRATOR', 'EDITOR', 'TRANSLATOR', 'REVIEWER');
create type public.account_status as enum ('INVITED', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED');
create type public.content_kind as enum ('news', 'wiki');
create type public.content_status as enum ('draft', 'in_review', 'approved', 'published', 'archived');
create type public.locale_code as enum ('ja', 'en', 'ru', 'ko', 'fr', 'ar');
create type public.locale_status as enum ('DRAFT', 'MACHINE_TRANSLATED', 'IN_REVIEW', 'VERIFIED', 'STALE');
create type public.ticket_kind as enum ('inquiry', 'feedback');
create type public.ticket_status as enum ('NEW', 'IN_PROGRESS', 'REPLIED', 'RESOLVED', 'SPAM');
create type public.delivery_state as enum ('pending', 'accepted', 'failed', 'disabled');
create type public.vote_choice as enum ('normal', 'strong');

-- ------------------------------------------------------------------ settings (private)
create table public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
insert into public.app_settings (key, value) values
  ('support.retention_days_after_close', '90'::jsonb),
  ('support.max_per_hour_per_client', '5'::jsonb);

-- ------------------------------------------------------------------ public author profiles
-- Contains public-safe fields only. The link to the login identity lives in staff_accounts (private).
create table public.public_author_profiles (
  author_id uuid primary key default gen_random_uuid(),
  staff_code text unique,                               -- RASCO-000001 (server generated)
  display_name text not null check (char_length(display_name) between 1 and 60),
  avatar_path text check (avatar_path is null or avatar_path ~ '^avatars/[a-z0-9/_-]+\.(webp|png|jpg)$'),
  title_label text check (title_label is null or char_length(title_label) <= 60),   -- public title, NOT a permission
  team text check (team is null or char_length(team) <= 60),
  bio text check (bio is null or char_length(bio) <= 600),
  languages public.locale_code[] not null default '{}',
  profile_url text check (profile_url is null or profile_url ~ '^https://[^\s"<>]+$'),
  public_visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create sequence public.staff_code_seq;

-- ------------------------------------------------------------------ staff accounts (private)
create table public.staff_accounts (
  user_id uuid primary key references auth.users (id) on delete restrict,
  author_id uuid not null unique references public.public_author_profiles (author_id),
  role public.staff_role not null,
  status public.account_status not null default 'INVITED',
  invited_by uuid references auth.users (id),
  invited_at timestamptz not null default now(),
  joined_at timestamptz,
  status_changed_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index staff_accounts_role_status on public.staff_accounts (role, status);

-- private profile fields (never exposed publicly)
create table public.private_staff_profiles (
  user_id uuid primary key references public.staff_accounts (user_id),
  legal_name text,
  notes text,
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------------ audit log (append-only)
create table public.audit_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,                                        -- auth user id or null for system/service
  action text not null,
  entity text not null,
  entity_id text,
  meta jsonb not null default '{}'::jsonb               -- safe metadata only (no bodies, no secrets)
);
create index audit_events_at on public.audit_events (at desc);

-- ------------------------------------------------------------------ capability model
create or replace function public.role_capabilities(r public.staff_role) returns text[]
language sql immutable set search_path = '' as $$
  select case r
    when 'OWNER' then array['content.edit','content.submit','content.review','content.publish','translation.edit',
                            'translation.review','staff.read','staff.manage','staff.manage_privileged','support.read',
                            'support.manage','config.manage','audit.read','games.edit']
    when 'CO_FOUNDER' then array['content.edit','content.submit','content.review','content.publish','translation.edit',
                            'translation.review','staff.read','support.read','support.manage','audit.read','games.edit']
    when 'ADMINISTRATOR' then array['content.edit','content.submit','content.review','content.publish','translation.edit',
                            'translation.review','support.read','support.manage','games.edit']
    when 'EDITOR' then array['content.edit','content.submit']
    when 'TRANSLATOR' then array['translation.edit']
    when 'REVIEWER' then array['content.review','translation.review']
  end
$$;

create or replace function public.is_privileged(r public.staff_role) returns boolean
language sql immutable set search_path = '' as $$ select r in ('OWNER','CO_FOUNDER','ADMINISTRATOR') $$;

-- Current actor's capability, re-checked on every call: ACTIVE account + role grant + MFA (aal2) for privileged roles.
create or replace function public.has_cap(cap text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff_accounts;
begin
  if auth.uid() is null then return false; end if;
  select * into s from public.staff_accounts where user_id = auth.uid();
  if not found or s.status <> 'ACTIVE' then return false; end if;
  if public.is_privileged(s.role) and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then return false; end if;
  return cap = any (public.role_capabilities(s.role));
end $$;

create or replace function public.require_cap(cap text) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_cap(cap) then raise exception 'permission denied: %', cap using errcode = '42501'; end if;
  return auth.uid();
end $$;

create or replace function public.audit(action text, entity text, entity_id text, meta jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_events (actor_id, action, entity, entity_id, meta) values (auth.uid(), action, entity, entity_id, coalesce(meta, '{}'::jsonb))
$$;

-- What the signed-in staff member may do (for the admin UI; the server still re-checks every action).
create or replace function public.my_staff_context() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff_accounts; p public.public_author_profiles;
begin
  if auth.uid() is null then return null; end if;
  select * into s from public.staff_accounts where user_id = auth.uid();
  if not found then return null; end if;
  select * into p from public.public_author_profiles where author_id = s.author_id;
  return jsonb_build_object(
    'role', s.role, 'status', s.status, 'author_id', s.author_id, 'staff_code', p.staff_code,
    'display_name', p.display_name, 'title_label', p.title_label, 'team', p.team, 'bio', p.bio,
    'languages', to_jsonb(p.languages), 'profile_url', p.profile_url, 'public_visible', p.public_visible,
    'mfa_required', public.is_privileged(s.role),
    'aal', coalesce(auth.jwt() ->> 'aal', 'aal1'),
    'capabilities', case when s.status = 'ACTIVE' and (not public.is_privileged(s.role) or coalesce(auth.jwt() ->> 'aal','aal1') = 'aal2')
                         then to_jsonb(public.role_capabilities(s.role)) else '[]'::jsonb end);
end $$;

-- ------------------------------------------------------------------ staff lifecycle
-- First owner: run ONCE by an authorized operator with the service role, after the owner has signed up and
-- verified their e-mail. Refuses if any OWNER already exists. See docs/SUPABASE.md.
create or replace function public.bootstrap_first_owner(p_user_id uuid, p_display_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare a uuid;
begin
  perform pg_advisory_xact_lock(hashtext('rasco.owner'));
  if exists (select 1 from public.staff_accounts where role = 'OWNER') then raise exception 'an owner already exists'; end if;
  if not exists (select 1 from auth.users where id = p_user_id and email_confirmed_at is not null) then
    raise exception 'user must exist and have a verified e-mail';
  end if;
  insert into public.public_author_profiles (display_name, staff_code)
    values (p_display_name, 'RASCO-' || lpad(nextval('public.staff_code_seq')::text, 6, '0')) returning author_id into a;
  insert into public.staff_accounts (user_id, author_id, role, status, joined_at) values (p_user_id, a, 'OWNER', 'ACTIVE', now());
  insert into public.audit_events (actor_id, action, entity, entity_id, meta) values (null, 'staff.bootstrap_owner', 'staff', p_user_id::text, '{}');
  return a;
end $$;

-- Called by the staff-invite Edge Function (service role) after it has created the auth invitation.
-- The inviting actor and capability are passed in and verified here as well.
create or replace function public.register_invitation(p_actor uuid, p_user_id uuid, p_role public.staff_role, p_display_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare actor public.staff_accounts; a uuid;
begin
  select * into actor from public.staff_accounts where user_id = p_actor;
  if not found or actor.status <> 'ACTIVE' or not ('staff.manage' = any (public.role_capabilities(actor.role))) then
    raise exception 'permission denied: staff.manage' using errcode = '42501';
  end if;
  if p_role in ('OWNER', 'CO_FOUNDER') and not ('staff.manage_privileged' = any (public.role_capabilities(actor.role))) then
    raise exception 'permission denied: staff.manage_privileged' using errcode = '42501';
  end if;
  if exists (select 1 from public.staff_accounts where user_id = p_user_id) then raise exception 'already staff'; end if;
  insert into public.public_author_profiles (display_name, staff_code)
    values (p_display_name, 'RASCO-' || lpad(nextval('public.staff_code_seq')::text, 6, '0')) returning author_id into a;
  insert into public.staff_accounts (user_id, author_id, role, status, invited_by) values (p_user_id, a, p_role, 'INVITED', p_actor);
  insert into public.audit_events (actor_id, action, entity, entity_id, meta) values (p_actor, 'staff.invite', 'staff', p_user_id::text, jsonb_build_object('role', p_role));
  return a;
end $$;

-- The invited person, signed in through their own invitation link, activates their account.
create or replace function public.accept_invitation() returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.staff_accounts set status = 'ACTIVE', joined_at = now(), status_changed_at = now(), updated_at = now()
   where user_id = auth.uid() and status = 'INVITED';
  if not found then raise exception 'no pending invitation'; end if;
  perform public.audit('staff.accept_invitation', 'staff', auth.uid()::text);
end $$;

-- Role / status changes. Owners are protected: the last ACTIVE owner can never be demoted, suspended or deactivated.
create or replace function public.set_staff_role(p_user_id uuid, p_role public.staff_role) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.require_cap('staff.manage'); target public.staff_accounts;
begin
  if p_user_id = actor then raise exception 'cannot change own role' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('rasco.owner'));
  select * into target from public.staff_accounts where user_id = p_user_id for update;
  if not found then raise exception 'not staff'; end if;
  if (target.role in ('OWNER','CO_FOUNDER') or p_role in ('OWNER','CO_FOUNDER')) and not public.has_cap('staff.manage_privileged') then
    raise exception 'permission denied: staff.manage_privileged' using errcode = '42501';
  end if;
  if target.role = 'OWNER' and p_role <> 'OWNER' and target.status = 'ACTIVE'
     and (select count(*) from public.staff_accounts where role = 'OWNER' and status = 'ACTIVE') <= 1 then
    raise exception 'cannot remove the last active owner';
  end if;
  update public.staff_accounts set role = p_role, updated_at = now() where user_id = p_user_id;
  perform public.audit('staff.set_role', 'staff', p_user_id::text, jsonb_build_object('from', target.role, 'to', p_role));
end $$;

create or replace function public.set_staff_status(p_user_id uuid, p_status public.account_status) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.require_cap('staff.manage'); target public.staff_accounts;
begin
  if p_status = 'INVITED' then raise exception 'invalid status'; end if;
  perform pg_advisory_xact_lock(hashtext('rasco.owner'));
  select * into target from public.staff_accounts where user_id = p_user_id for update;
  if not found then raise exception 'not staff'; end if;
  if target.role in ('OWNER','CO_FOUNDER') and not public.has_cap('staff.manage_privileged') then
    raise exception 'permission denied: staff.manage_privileged' using errcode = '42501';
  end if;
  if target.role = 'OWNER' and target.status = 'ACTIVE' and p_status <> 'ACTIVE'
     and (select count(*) from public.staff_accounts where role = 'OWNER' and status = 'ACTIVE') <= 1 then
    raise exception 'cannot remove the last active owner';
  end if;
  update public.staff_accounts set status = p_status, status_changed_at = now(), updated_at = now() where user_id = p_user_id;
  perform public.audit('staff.set_status', 'staff', p_user_id::text, jsonb_build_object('from', target.status, 'to', p_status));
end $$;

-- Staff directory (no e-mails here; the invite function reads e-mail with the service role when needed).
create or replace function public.staff_directory() returns table (
  user_id uuid, author_id uuid, staff_code text, display_name text, role public.staff_role, status public.account_status,
  invited_at timestamptz, joined_at timestamptz, published_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_cap('staff.read') then return; end if;
  return query select s.user_id, s.author_id, p.staff_code, p.display_name, s.role, s.status, s.invited_at, s.joined_at,
         (select count(*) from public.content_items c where c.original_author_id = s.author_id and c.status = 'published')
    from public.staff_accounts s join public.public_author_profiles p using (author_id)
   order by s.invited_at;
end $$;

-- Own public profile (only permitted fields). Role label is a public title, not a permission.
create or replace function public.update_my_profile(p_display_name text, p_title_label text, p_team text, p_bio text,
  p_languages public.locale_code[], p_profile_url text, p_public_visible boolean, p_avatar_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.staff_accounts;
begin
  select * into s from public.staff_accounts where user_id = auth.uid();
  if not found or s.status <> 'ACTIVE' then raise exception 'permission denied' using errcode = '42501'; end if;
  update public.public_author_profiles set display_name = p_display_name, title_label = nullif(p_title_label, ''),
    team = nullif(p_team, ''), bio = nullif(p_bio, ''), languages = coalesce(p_languages, '{}'),
    profile_url = nullif(p_profile_url, ''), public_visible = p_public_visible,
    avatar_path = nullif(p_avatar_path, ''), updated_at = now()
   where author_id = s.author_id;
  perform public.audit('profile.update', 'author', s.author_id::text);
end $$;

-- ------------------------------------------------------------------ games (public data; release dates stay NULL until announced)
create table public.games (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9-]*$'),
  name text not null,
  release_date date,                                   -- NULL until officially announced
  gameplay_media_available boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.games (id, name, release_date, gameplay_media_available) values
  ('almaz-online', 'ALMAZ ONLINE', null, true),
  ('mode-city-wars', 'MODE CITY WARS', null, true),
  ('mode-city-rp', 'MODE CITY RP', null, false);

-- ------------------------------------------------------------------ CMS
create table public.content_items (
  id uuid primary key default gen_random_uuid(),
  kind public.content_kind not null,
  slug text not null check (slug ~ '^[a-z0-9][a-z0-9-]{0,79}$'),
  status public.content_status not null default 'draft',
  version integer not null default 1,                   -- optimistic concurrency
  game_ids text[] not null default '{}',
  created_by uuid not null,                             -- auth user id (private)
  original_author_id uuid references public.public_author_profiles (author_id),  -- null = legacy / unknown
  last_edited_by uuid references public.public_author_profiles (author_id),
  published_by uuid references public.public_author_profiles (author_id),
  author_snapshot jsonb,                                -- public attribution frozen at publish time
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  review_note text,
  unique (kind, slug)
);
create index content_items_public on public.content_items (kind, status, published_at desc);

create table public.content_translations (
  item_id uuid not null references public.content_items (id),
  locale public.locale_code not null,
  title text not null check (char_length(title) between 1 and 160),
  body_md text not null default '' check (char_length(body_md) <= 60000),
  blocks jsonb,
  status public.locale_status not null default 'DRAFT',
  source_version integer,                               -- canonical (ja) version this translation is based on
  translator_id uuid references public.public_author_profiles (author_id),
  reviewer_id uuid references public.public_author_profiles (author_id),
  verified_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (item_id, locale)
);

create table public.content_revisions (
  id bigint generated always as identity primary key,
  item_id uuid not null references public.content_items (id),
  version integer not null,
  locale public.locale_code not null,
  title text not null,
  body_md text not null,
  blocks jsonb,
  status public.content_status not null,
  edited_by uuid references public.public_author_profiles (author_id),
  at timestamptz not null default now()
);
create index content_revisions_item on public.content_revisions (item_id, id desc);

create or replace function public.actor_author_id() returns uuid
language sql stable security definer set search_path = '' as $$ select author_id from public.staff_accounts where user_id = auth.uid() $$;

create or replace function public.author_snapshot(a uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when p.public_visible then jsonb_build_object('author_id', p.author_id, 'display_name', p.display_name,
    'title_label', p.title_label, 'avatar_path', p.avatar_path, 'staff_code', p.staff_code)
    else jsonb_build_object('author_id', p.author_id, 'display_name', 'TEAM RASCO') end
  from public.public_author_profiles p where p.author_id = a
$$;

-- Create a draft (canonical Japanese text).
create or replace function public.cms_create(p_kind public.content_kind, p_slug text, p_title text, p_body_md text, p_blocks jsonb, p_game_ids text[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.require_cap('content.edit'); me uuid := public.actor_author_id(); id uuid;
begin
  if exists (select 1 from unnest(coalesce(p_game_ids, '{}')) g where g not in (select gg.id from public.games gg)) then raise exception 'unknown game'; end if;
  insert into public.content_items (kind, slug, created_by, original_author_id, last_edited_by, game_ids)
    values (p_kind, p_slug, actor, me, me, coalesce(p_game_ids, '{}')) returning content_items.id into id;
  insert into public.content_translations (item_id, locale, title, body_md, blocks, status, source_version)
    values (id, 'ja', p_title, coalesce(p_body_md, ''), p_blocks, 'DRAFT', 1);
  insert into public.content_revisions (item_id, version, locale, title, body_md, blocks, status, edited_by)
    values (id, 1, 'ja', p_title, coalesce(p_body_md, ''), p_blocks, 'draft', me);
  perform public.audit('content.create', p_kind::text, id::text);
  return id;
end $$;

-- Edit canonical text. Requires the version the editor started from (edit-conflict protection).
-- Editing published content is allowed for publishers only and moves nothing out of 'published' until they decide.
create or replace function public.cms_update(p_id uuid, p_expected_version integer, p_title text, p_body_md text, p_blocks jsonb, p_game_ids text[])
returns integer language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.require_cap('content.edit'); me uuid := public.actor_author_id(); c public.content_items; v integer;
begin
  select * into c from public.content_items where id = p_id for update;
  if not found then raise exception 'not found'; end if;
  if c.version <> p_expected_version then raise exception 'version conflict' using errcode = '40001'; end if;
  if c.status in ('published', 'approved') and not public.has_cap('content.publish') then raise exception 'permission denied: content.publish' using errcode = '42501'; end if;
  if c.status = 'archived' then raise exception 'archived'; end if;
  if c.status = 'in_review' and not public.has_cap('content.review') then raise exception 'in review'; end if;
  if exists (select 1 from unnest(coalesce(p_game_ids, '{}')) g where g not in (select gg.id from public.games gg)) then raise exception 'unknown game'; end if;
  v := c.version + 1;
  update public.content_items set version = v, last_edited_by = me, updated_at = now(), game_ids = coalesce(p_game_ids, '{}') where id = p_id;
  update public.content_translations set title = p_title, body_md = coalesce(p_body_md, ''), blocks = p_blocks, source_version = v, updated_at = now()
   where item_id = p_id and locale = 'ja';
  -- canonical change: every reviewed/verified translation becomes stale
  update public.content_translations set status = 'STALE', updated_at = now() where item_id = p_id and locale <> 'ja' and status <> 'STALE';
  insert into public.content_revisions (item_id, version, locale, title, body_md, blocks, status, edited_by)
    values (p_id, v, 'ja', p_title, coalesce(p_body_md, ''), p_blocks, c.status, me);
  perform public.audit('content.edit', c.kind::text, p_id::text, jsonb_build_object('version', v));
  return v;
end $$;

-- Workflow transitions: draft -> in_review -> approved -> published -> archived; reject -> draft; unpublish -> draft.
create or replace function public.cms_transition(p_id uuid, p_expected_version integer, p_to public.content_status, p_note text default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare c public.content_items; cap text; me uuid; v integer;
begin
  if auth.uid() is null then raise exception 'permission denied' using errcode = '42501'; end if;
  select * into c from public.content_items where id = p_id for update;
  if not found then raise exception 'not found'; end if;
  if c.version <> p_expected_version then raise exception 'version conflict' using errcode = '40001'; end if;
  cap := case
    when c.status = 'draft' and p_to = 'in_review' then 'content.submit'
    when c.status = 'in_review' and p_to in ('approved', 'draft') then 'content.review'
    when c.status = 'approved' and p_to in ('published', 'draft') then 'content.publish'
    when c.status = 'published' and p_to in ('archived', 'draft') then 'content.publish'
    when c.status = 'archived' and p_to = 'draft' then 'content.publish'
    else null end;
  if cap is null then raise exception 'invalid transition % -> %', c.status, p_to; end if;
  perform public.require_cap(cap);
  me := public.actor_author_id();
  v := c.version + 1;
  update public.content_items set status = p_to, version = v, updated_at = now(), review_note = left(p_note, 500),
    published_at = case when p_to = 'published' then now() else published_at end,
    published_by = case when p_to = 'published' then me else published_by end,
    author_snapshot = case when p_to = 'published' then public.author_snapshot(coalesce(original_author_id, me)) else author_snapshot end
   where id = p_id;
  perform public.audit('content.' || p_to::text, c.kind::text, p_id::text, jsonb_build_object('from', c.status, 'version', v));
  return v;
end $$;

-- Translations: translators edit non-canonical locales only.
create or replace function public.cms_save_translation(p_id uuid, p_locale public.locale_code, p_title text, p_body_md text, p_blocks jsonb, p_machine boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.require_cap('translation.edit'); me uuid := public.actor_author_id(); src integer;
begin
  if p_locale = 'ja' then raise exception 'canonical text is edited with cms_update' using errcode = '42501'; end if;
  -- source = version of the canonical Japanese text (workflow transitions do not change it)
  select source_version into src from public.content_translations where item_id = p_id and locale = 'ja';
  if not found then raise exception 'not found'; end if;
  insert into public.content_translations (item_id, locale, title, body_md, blocks, status, source_version, translator_id)
    values (p_id, p_locale, p_title, coalesce(p_body_md, ''), p_blocks, (case when p_machine then 'MACHINE_TRANSLATED' else 'DRAFT' end)::public.locale_status, src, me)
  on conflict (item_id, locale) do update set title = excluded.title, body_md = excluded.body_md, blocks = excluded.blocks,
    status = excluded.status, source_version = src, translator_id = me, reviewer_id = null, verified_at = null, updated_at = now();
  insert into public.content_revisions (item_id, version, locale, title, body_md, blocks, status, edited_by)
    select p_id, src, p_locale, p_title, coalesce(p_body_md, ''), p_blocks, status, me from public.content_items where id = p_id;
  perform public.audit('translation.edit', 'content', p_id::text, jsonb_build_object('locale', p_locale));
end $$;

-- Mark a translation as human-verified (only by a reviewer; never automatic).
create or replace function public.cms_review_translation(p_id uuid, p_locale public.locale_code, p_verified boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.require_cap('translation.review'); me uuid := public.actor_author_id(); t public.content_translations; cur integer;
begin
  select * into t from public.content_translations where item_id = p_id and locale = p_locale for update;
  if not found or p_locale = 'ja' then raise exception 'not found'; end if;
  select source_version into cur from public.content_translations where item_id = p_id and locale = 'ja';
  if p_verified and t.source_version is distinct from cur then raise exception 'translation is stale: update it first'; end if;
  if p_verified and t.translator_id = me then raise exception 'a translator cannot verify their own translation' using errcode = '42501'; end if;
  update public.content_translations set status = case when p_verified then 'VERIFIED' else 'DRAFT' end::public.locale_status,
    reviewer_id = me, verified_at = case when p_verified then now() else null end, updated_at = now()
   where item_id = p_id and locale = p_locale;
  perform public.audit('translation.review', 'content', p_id::text, jsonb_build_object('locale', p_locale, 'verified', p_verified));
end $$;

-- Roll back canonical text to an earlier revision (creates a new version; history is kept).
create or replace function public.cms_rollback(p_id uuid, p_expected_version integer, p_revision_id bigint) returns integer
language plpgsql security definer set search_path = '' as $$
declare r public.content_revisions;
begin
  select * into r from public.content_revisions where id = p_revision_id and item_id = p_id and locale = 'ja';
  if not found then raise exception 'revision not found'; end if;
  return public.cms_update(p_id, p_expected_version, r.title, r.body_md, r.blocks, (select game_ids from public.content_items where id = p_id));
end $$;

-- Staff view of items (drafts included) — only for staff with content capabilities.
create or replace function public.cms_list() returns table (id uuid, kind public.content_kind, slug text, status public.content_status,
  version integer, title text, updated_at timestamptz, published_at timestamptz, original_author text, translations jsonb)
language sql stable security definer set search_path = '' as $$
  select c.id, c.kind, c.slug, c.status, c.version, t.title, c.updated_at, c.published_at, p.display_name,
         (select jsonb_object_agg(x.locale, x.status) from public.content_translations x where x.item_id = c.id and x.locale <> 'ja')
    from public.content_items c
    join public.content_translations t on t.item_id = c.id and t.locale = 'ja'
    left join public.public_author_profiles p on p.author_id = c.original_author_id
   where public.has_cap('content.edit') or public.has_cap('content.review') or public.has_cap('translation.edit')
   order by c.updated_at desc
$$;

create or replace function public.cms_get(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (public.has_cap('content.edit') or public.has_cap('content.review') or public.has_cap('translation.edit')) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  return (select jsonb_build_object('item', to_jsonb(c) - 'created_by',
    'translations', (select jsonb_agg(to_jsonb(t)) from public.content_translations t where t.item_id = c.id),
    'revisions', (select jsonb_agg(jsonb_build_object('id', r.id, 'version', r.version, 'locale', r.locale, 'status', r.status, 'at', r.at, 'title', r.title) order by r.id desc)
                    from public.content_revisions r where r.item_id = c.id))
    from public.content_items c where c.id = p_id);
end $$;

-- ------------------------------------------------------------------ interest votes
create table public.game_interest_votes (
  game_id text not null references public.games (id),
  voter_id uuid not null,                               -- auth.uid() (anonymous or signed-in)
  choice public.vote_choice not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (game_id, voter_id)
);

create or replace function public.get_interest_summary(p_game_id text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'normal', (select count(*) from public.game_interest_votes where game_id = p_game_id and choice = 'normal'),
    'strong', (select count(*) from public.game_interest_votes where game_id = p_game_id and choice = 'strong'),
    'mine', (select choice from public.game_interest_votes where game_id = p_game_id and voter_id = auth.uid()))
  where exists (select 1 from public.games where id = p_game_id)
$$;

-- One vote per game per identity; null withdraws. Idempotent and concurrency-safe (primary key + upsert).
create or replace function public.set_interest_vote(p_game_id text, p_choice public.vote_choice) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'sign-in required' using errcode = '42501'; end if;
  if not exists (select 1 from public.games where id = p_game_id) then raise exception 'unknown game'; end if;
  if p_choice is null then
    delete from public.game_interest_votes where game_id = p_game_id and voter_id = auth.uid();
  else
    insert into public.game_interest_votes (game_id, voter_id, choice) values (p_game_id, auth.uid(), p_choice)
    on conflict (game_id, voter_id) do update set choice = excluded.choice, updated_at = now();
  end if;
  return public.get_interest_summary(p_game_id);
end $$;

-- ------------------------------------------------------------------ community links
create table public.public_community_links (
  key text primary key check (key ~ '^(team|game:[a-z0-9-]+)$'),
  url text not null check (url ~ '^https://(discord\.gg/[A-Za-z0-9-]{2,32}|(www\.)?discord\.com/invite/[A-Za-z0-9-]{2,32})$'),
  published boolean not null default false,
  updated_at timestamptz not null default now()
);

create or replace function public.set_community_link(p_key text, p_url text, p_published boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.require_cap('config.manage');
begin
  if p_url is null or p_url = '' then
    delete from public.public_community_links where key = p_key;
  else
    insert into public.public_community_links (key, url, published) values (p_key, p_url, p_published)
    on conflict (key) do update set url = excluded.url, published = excluded.published, updated_at = now();
  end if;
  perform public.audit('community.set_link', 'community', p_key, jsonb_build_object('published', p_published));
end $$;

-- All links (including unpublished) for the staff settings screen.
create or replace function public.community_links_all() returns setof public.public_community_links
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_cap('config.manage');
  return query select * from public.public_community_links order by key;
end $$;

-- ------------------------------------------------------------------ support / feedback (private)
create sequence public.ticket_seq;
create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  display_id text not null unique,                      -- RSC-2026-000001
  kind public.ticket_kind not null,
  category text not null check (char_length(category) <= 40),
  game text check (game is null or char_length(game) <= 40),
  subject text not null check (char_length(subject) between 1 and 160),
  body text not null check (char_length(body) between 1 and 8000),
  contact_name text check (contact_name is null or char_length(contact_name) <= 80),
  reply_email text check (reply_email is null or (char_length(reply_email) <= 254 and reply_email ~ '^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$')),
  diagnostics jsonb,
  status public.ticket_status not null default 'NEW',
  assigned_to uuid references public.public_author_profiles (author_id),
  idempotency_key text not null unique check (char_length(idempotency_key) between 16 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz
);
create index support_tickets_status on public.support_tickets (kind, status, created_at desc);

create table public.support_delivery (
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  recipient_role text not null check (recipient_role in ('rasco_to', 'milo_cc')),
  state public.delivery_state not null default 'pending',
  attempts integer not null default 0,
  provider_message_id text,
  last_error text,
  next_attempt_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (ticket_id, recipient_role)
);

create table public.support_notes (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  author_id uuid references public.public_author_profiles (author_id),
  note text not null check (char_length(note) between 1 and 4000),
  at timestamptz not null default now()
);

-- Rate limit buckets: a salted daily hash of the client address — never the address itself.
create table public.support_rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (bucket, window_start)
);

-- Service-role only: create a ticket (+ pending delivery rows) idempotently. Returns the existing ticket on retry.
create or replace function public.support_create_ticket(p jsonb, p_delivery_enabled boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t public.support_tickets; existing public.support_tickets;
begin
  select * into existing from public.support_tickets where idempotency_key = p ->> 'idempotency_key';
  if found then return jsonb_build_object('id', existing.id, 'display_id', existing.display_id, 'duplicate', true); end if;
  insert into public.support_tickets (display_id, kind, category, game, subject, body, contact_name, reply_email, diagnostics, idempotency_key)
  values ('RSC-' || to_char(now() at time zone 'UTC', 'YYYY') || '-' || lpad(nextval('public.ticket_seq')::text, 6, '0'),
          (p ->> 'kind')::public.ticket_kind, p ->> 'category', p ->> 'game', p ->> 'subject', p ->> 'body',
          p ->> 'contact_name', p ->> 'reply_email', p -> 'diagnostics', p ->> 'idempotency_key')
  returning * into t;
  insert into public.support_delivery (ticket_id, recipient_role, state)
    values (t.id, 'rasco_to', case when p_delivery_enabled then 'pending' else 'disabled' end::public.delivery_state),
           (t.id, 'milo_cc', case when p_delivery_enabled then 'pending' else 'disabled' end::public.delivery_state);
  insert into public.audit_events (actor_id, action, entity, entity_id, meta) values (null, 'support.create', 'ticket', t.id::text, jsonb_build_object('kind', t.kind));
  return jsonb_build_object('id', t.id, 'display_id', t.display_id, 'duplicate', false);
end $$;

create or replace function public.support_rate_hit(p_bucket text, p_limit integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare w timestamptz := date_trunc('hour', now()); n integer;
begin
  insert into public.support_rate_limits (bucket, window_start, hits) values (p_bucket, w, 1)
  on conflict (bucket, window_start) do update set hits = public.support_rate_limits.hits + 1 returning hits into n;
  delete from public.support_rate_limits where window_start < now() - interval '2 days';
  return n <= p_limit;
end $$;

-- Staff inbox
create or replace function public.support_list(p_kind public.ticket_kind default null, p_status public.ticket_status default null, p_query text default null)
returns table (id uuid, display_id text, kind public.ticket_kind, category text, game text, subject text, status public.ticket_status,
  created_at timestamptz, assigned_to uuid, delivery jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_cap('support.read');
  return query select t.id, t.display_id, t.kind, t.category, t.game, t.subject, t.status, t.created_at, t.assigned_to,
      (select jsonb_object_agg(d.recipient_role, d.state) from public.support_delivery d where d.ticket_id = t.id)
    from public.support_tickets t
   where (p_kind is null or t.kind = p_kind) and (p_status is null or t.status = p_status)
     and (p_query is null or t.subject ilike '%' || p_query || '%' or t.display_id ilike '%' || p_query || '%')
   order by t.created_at desc limit 200;
end $$;

create or replace function public.support_get(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_cap('support.read');
  return (select jsonb_build_object('ticket', to_jsonb(t) - 'idempotency_key',
      'delivery', (select jsonb_agg(to_jsonb(d) - 'ticket_id') from public.support_delivery d where d.ticket_id = t.id),
      'notes', (select jsonb_agg(jsonb_build_object('note', n.note, 'at', n.at, 'author', p.display_name) order by n.id)
                  from public.support_notes n left join public.public_author_profiles p on p.author_id = n.author_id where n.ticket_id = t.id))
    from public.support_tickets t where t.id = p_id);
end $$;

create or replace function public.support_update(p_id uuid, p_status public.ticket_status, p_assign_to_me boolean, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.require_cap('support.manage'); me uuid := public.actor_author_id();
begin
  update public.support_tickets set status = coalesce(p_status, status), updated_at = now(),
    assigned_to = case when p_assign_to_me then me else assigned_to end,
    closed_at = case when p_status in ('RESOLVED', 'SPAM') then now() when p_status is not null then null else closed_at end
   where id = p_id;
  if not found then raise exception 'not found'; end if;
  if p_note is not null and p_note <> '' then insert into public.support_notes (ticket_id, author_id, note) values (p_id, me, p_note); end if;
  perform public.audit('support.update', 'ticket', p_id::text, jsonb_build_object('status', p_status));
end $$;

-- Retention: delete tickets closed longer than the configured number of days (schedule daily with pg_cron).
create or replace function public.support_purge_expired() returns integer
language plpgsql security definer set search_path = '' as $$
declare days integer := (select (value)::text::integer from public.app_settings where key = 'support.retention_days_after_close'); n integer;
begin
  delete from public.support_tickets where closed_at is not null and closed_at < now() - make_interval(days => days);
  get diagnostics n = row_count;
  insert into public.audit_events (actor_id, action, entity, entity_id, meta) values (null, 'support.purge', 'ticket', null, jsonb_build_object('deleted', n));
  return n;
end $$;

create or replace function public.audit_list(p_limit integer default 200) returns setof public.audit_events
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_cap('audit.read');
  return query select * from public.audit_events order by id desc limit least(greatest(p_limit, 1), 1000);
end $$;

-- ------------------------------------------------------------------ public read views
-- Published content with public attribution only (no internal user ids, no drafts).
create view public.published_content with (security_barrier = true) as
  select c.id, c.kind, c.slug, c.game_ids, c.published_at, c.updated_at, c.author_snapshot,
         t.locale, t.title, t.body_md, t.blocks, t.status as locale_status,
         (t.locale = 'ja' or (t.status = 'VERIFIED' and t.source_version = j.source_version)) as reviewed
    from public.content_items c
    join public.content_translations t on t.item_id = c.id
    join public.content_translations j on j.item_id = c.id and j.locale = 'ja'
   where c.status = 'published'
     -- unreviewed drafts and stale translations are never public; the site falls back to the Japanese original
     and (t.locale = 'ja' or (t.status in ('MACHINE_TRANSLATED', 'IN_REVIEW', 'VERIFIED') and t.source_version = j.source_version));

create view public.public_authors with (security_barrier = true) as
  select author_id, staff_code, display_name, avatar_path, title_label, team, bio, languages, profile_url
    from public.public_author_profiles where public_visible;

-- ------------------------------------------------------------------ RLS and grants
alter table public.app_settings enable row level security;
alter table public.public_author_profiles enable row level security;
alter table public.staff_accounts enable row level security;
alter table public.private_staff_profiles enable row level security;
alter table public.audit_events enable row level security;
alter table public.games enable row level security;
alter table public.content_items enable row level security;
alter table public.content_translations enable row level security;
alter table public.content_revisions enable row level security;
alter table public.game_interest_votes enable row level security;
alter table public.public_community_links enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_delivery enable row level security;
alter table public.support_notes enable row level security;
alter table public.support_rate_limits enable row level security;

-- Only these policies exist; everything else is denied.
create policy games_public_read on public.games for select to anon, authenticated using (true);
create policy links_public_read on public.public_community_links for select to anon, authenticated using (published);
create policy votes_own_read on public.game_interest_votes for select to authenticated using (voter_id = auth.uid());

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant select on public.games, public.public_community_links to anon, authenticated;
grant select on public.game_interest_votes to authenticated;
-- views run with the owner's rights but only expose published / public-safe columns
grant select on public.published_content, public.public_authors to anon, authenticated;

grant execute on function public.get_interest_summary(text) to anon, authenticated;
grant execute on function public.set_interest_vote(text, public.vote_choice) to authenticated;
grant execute on function public.has_cap(text), public.my_staff_context(), public.accept_invitation(),
  public.set_staff_role(uuid, public.staff_role), public.set_staff_status(uuid, public.account_status), public.staff_directory(),
  public.update_my_profile(text, text, text, text, public.locale_code[], text, boolean, text),
  public.cms_create(public.content_kind, text, text, text, jsonb, text[]), public.cms_update(uuid, integer, text, text, jsonb, text[]),
  public.cms_transition(uuid, integer, public.content_status, text), public.cms_save_translation(uuid, public.locale_code, text, text, jsonb, boolean),
  public.cms_review_translation(uuid, public.locale_code, boolean), public.cms_rollback(uuid, integer, bigint),
  public.cms_list(), public.cms_get(uuid), public.set_community_link(text, text, boolean), public.community_links_all(),
  public.support_list(public.ticket_kind, public.ticket_status, text), public.support_get(uuid),
  public.support_update(uuid, public.ticket_status, boolean, text), public.audit_list(integer)
  to authenticated;
-- service role only (Edge Functions / operator)
grant execute on function public.bootstrap_first_owner(uuid, text), public.register_invitation(uuid, uuid, public.staff_role, text),
  public.support_create_ticket(jsonb, boolean), public.support_rate_hit(text, integer), public.support_purge_expired()
  to service_role;

commit;
