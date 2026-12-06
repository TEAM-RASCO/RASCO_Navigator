-- Master Spec REV.07 Q271 / REV.06 Q228 — enum values only (kept in their own migration: PostgreSQL cannot use a new
-- enum value inside the transaction that adds it). Additive; existing data is unchanged.
alter type public.staff_role add value if not exists 'CONTRIBUTOR';
alter type public.locale_code add value if not exists 'bn';
alter type public.locale_code add value if not exists 'es';
alter type public.locale_code add value if not exists 'de';
alter type public.locale_code add value if not exists 'pt';
alter type public.locale_code add value if not exists 'hi';
alter type public.locale_code add value if not exists 'zh-Hans';
alter type public.locale_code add value if not exists 'zh-Hant';
alter type public.locale_code add value if not exists 'id';
alter type public.locale_code add value if not exists 'am';
