-- Setup automation (2026-12-07) — additive.
--  * First owner without manual SQL: the first user who was INVITED (Supabase dashboard → Authentication → Users →
--    Invite user) and confirms that invitation becomes OWNER, once, while no owner exists. Public sign-ups never carry
--    invited_at, anonymous users are skipped, and staff-invite cannot run before an owner exists, so only the project
--    administrator's own dashboard invitation can trigger it. bootstrap_first_owner() keeps its "only once" lock.
--  * Rate-limit salt generated inside the database (never typed, shown or committed); read by support-submit with the
--    service role when RATE_LIMIT_SALT is not set as a function secret.

insert into public.app_settings (key, value)
  values ('support.rate_limit_salt', to_jsonb(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')))
  on conflict (key) do nothing;

create or replace function public.auto_bootstrap_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.invited_at is null or new.email_confirmed_at is null or coalesce(new.is_anonymous, false) then return new; end if;
  if tg_op = 'UPDATE' and old.email_confirmed_at is not null then return new; end if;
  if exists (select 1 from public.staff_accounts where role = 'OWNER') then return new; end if;
  if exists (select 1 from public.staff_accounts where user_id = new.id) then return new; end if;
  begin
    perform public.bootstrap_first_owner(new.id, 'Cartoon');
  exception when others then
    -- never block the sign-in itself; leave a trace for the operator
    insert into public.audit_events (actor_id, action, entity, entity_id, meta)
      values (null, 'staff.bootstrap_owner_failed', 'staff', new.id::text, jsonb_build_object('error', left(sqlerrm, 200)));
  end;
  return new;
end $$;
revoke execute on function public.auto_bootstrap_owner() from public, anon, authenticated;

drop trigger if exists rasco_auto_bootstrap_owner on auth.users;
create trigger rasco_auto_bootstrap_owner after insert or update on auth.users
  for each row execute function public.auto_bootstrap_owner();
