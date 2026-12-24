-- 2026-12-24 game lineup: MODE CITY titles removed; MERIDIAN added (ALMAZ stays, on hold in the catalogue).
-- Idempotent: safe to run more than once.
delete from public.game_interest_votes where game_id in ('mode-city-wars', 'mode-city-rp');
delete from public.games where id in ('mode-city-wars', 'mode-city-rp');
insert into public.games (id, name, release_date, gameplay_media_available)
  values ('meridian-blue-christmas', 'MERIDIAN: BLUE CHRISTMAS', null, true)
  on conflict (id) do nothing;
