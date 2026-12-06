-- Master Spec REV.01 Q04/Q05, REV.07 Q271/Q278/Q279 — additive.
--  * six levels: L5 Founder (OWNER = Cartoon), L4 Co-Founder (CO_FOUNDER = Milo), L3 Administrator, L2 Editor,
--    L1 Contributor (CONTRIBUTOR; TRANSLATOR and REVIEWER are L1 permission presets), L0 User (no login, no row).
--  * individual permissions on top of the role (extra_caps / revoked_caps), never privileged staff management.
--  * per-account access expiry: after access_expires_at every capability is refused (automatic stop, Q278).
--  * every check stays server-side (RLS / security definer functions); the browser is never trusted (08 §2).

create or replace function public.role_level(r public.staff_role) returns int
language sql immutable set search_path = '' as $$
  select case r when 'OWNER' then 5 when 'CO_FOUNDER' then 4 when 'ADMINISTRATOR' then 3 when 'EDITOR' then 2 else 1 end
$$;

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
    when 'CONTRIBUTOR' then array['content.edit']
    when 'TRANSLATOR' then array['translation.edit']
    when 'REVIEWER' then array['content.review','translation.review']
  end
$$;

alter table public.staff_accounts
  add column if not exists access_expires_at timestamptz,
  add column if not exists extra_caps text[] not null default '{}',
  add column if not exists revoked_caps text[] not null default '{}';
alter table public.staff_accounts drop constraint if exists staff_accounts_extra_caps_safe;
alter table public.staff_accounts add constraint staff_accounts_extra_caps_safe
  check (not (extra_caps && array['staff.manage','staff.manage_privileged','config.manage','audit.read']));

/** effective capabilities of an account right now (role + extra − revoked; nothing when not ACTIVE or expired) */
create or replace function public.effective_caps(s public.staff_accounts) returns text[]
language sql stable set search_path = '' as $$
  select case
    when s.status <> 'ACTIVE' then '{}'::text[]
    when s.access_expires_at is not null and s.access_expires_at <= now() then '{}'::text[]
    else array(select c from unnest(public.role_capabilities(s.role) || s.extra_caps) c where not c = any (s.revoked_caps) group by c)
  end
$$;

create or replace function public.has_cap(cap text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare s public.staff_accounts;
begin
  if auth.uid() is null then return false; end if;
  select * into s from public.staff_accounts where user_id = auth.uid();
  if not found then return false; end if;
  if public.is_privileged(s.role) and coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then return false; end if;
  return cap = any (public.effective_caps(s));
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
    'mfa_required', public.is_privileged(s.role),
    'aal', coalesce(auth.jwt() ->> 'aal', 'aal1'),
    'access_expires_at', s.access_expires_at,
    'capabilities', case when not public.is_privileged(s.role) or coalesce(auth.jwt() ->> 'aal','aal1') = 'aal2'
                         then to_jsonb(public.effective_caps(s)) else '[]'::jsonb end);
end $$;

/** Q04/Q278: set or clear an account's access expiry. Requires staff.manage; privileged targets need staff.manage_privileged. */
create or replace function public.set_access_expiry(p_user_id uuid, p_expires timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.require_cap('staff.manage'); target public.staff_accounts;
begin
  select * into target from public.staff_accounts where user_id = p_user_id for update;
  if not found then raise exception 'unknown account' using errcode = 'P0002'; end if;
  if p_user_id = actor then raise exception 'cannot change own access' using errcode = '42501'; end if;
  if public.is_privileged(target.role) and not public.has_cap('staff.manage_privileged') then raise exception 'permission denied' using errcode = '42501'; end if;
  update public.staff_accounts set access_expires_at = p_expires, updated_at = now() where user_id = p_user_id;
  perform public.audit('staff.access_expiry', 'staff', p_user_id::text, jsonb_build_object('expires', p_expires));
end $$;

/** Q05: grant / revoke individual capabilities (never staff management or audit). Same authority rules as above. */
create or replace function public.set_individual_caps(p_user_id uuid, p_extra text[], p_revoked text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.require_cap('staff.manage'); target public.staff_accounts;
begin
  select * into target from public.staff_accounts where user_id = p_user_id for update;
  if not found then raise exception 'unknown account' using errcode = 'P0002'; end if;
  if p_user_id = actor then raise exception 'cannot change own permissions' using errcode = '42501'; end if;
  if public.is_privileged(target.role) and not public.has_cap('staff.manage_privileged') then raise exception 'permission denied' using errcode = '42501'; end if;
  update public.staff_accounts set extra_caps = coalesce(p_extra, '{}'), revoked_caps = coalesce(p_revoked, '{}'), updated_at = now() where user_id = p_user_id;
  perform public.audit('staff.individual_caps', 'staff', p_user_id::text, jsonb_build_object('extra', p_extra, 'revoked', p_revoked));
end $$;

revoke all on function public.set_access_expiry(uuid, timestamptz) from public, anon;
revoke all on function public.set_individual_caps(uuid, text[], text[]) from public, anon;
grant execute on function public.set_access_expiry(uuid, timestamptz) to authenticated;
grant execute on function public.set_individual_caps(uuid, text[], text[]) to authenticated;
