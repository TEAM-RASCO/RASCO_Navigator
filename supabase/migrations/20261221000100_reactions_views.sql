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
