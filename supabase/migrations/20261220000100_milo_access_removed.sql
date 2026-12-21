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
      from public.staff_accounts s join public.public_author_profiles p on p.author_id = s.author_id
     where lower(p.display_name) = 'milo' and (s.role = 'CO_FOUNDER' or s.status <> 'SUSPENDED')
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
