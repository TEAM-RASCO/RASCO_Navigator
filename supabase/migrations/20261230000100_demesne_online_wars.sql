-- 2026-12-30: DEMESNE ONLINE WARS joins the lineup, so its page can count interest votes.
-- MODE CITY RP comes back in the catalogue only, as a stopped project: it takes no votes and needs no row here.
-- Idempotent: safe to run more than once.
insert into public.games (id, name, release_date, gameplay_media_available)
  values ('demesne-online-wars', 'DEMESNE ONLINE WARS', null, true)
  on conflict (id) do nothing;
