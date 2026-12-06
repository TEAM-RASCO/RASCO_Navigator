// Time-zone helpers shared by scheduled publishing (REV.05 Q168/Q169) and the clock tools (REV.06 Q238–Q243).
// Uses only the browser's Intl database (full IANA list where supported) — no external service.

/** every IANA zone the browser knows (Intl.supportedValuesOf), with a small fallback list */
export function zoneOptions(): string[] {
  try {
    const list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone');
    if (list?.length) return list.includes('UTC') ? list : ['UTC', ...list];
  } catch { /* old browser */ }
  return ['UTC', 'Asia/Tokyo', 'Asia/Seoul', 'Asia/Shanghai', 'Asia/Kolkata', 'Asia/Dhaka', 'Asia/Jakarta', 'Africa/Addis_Ababa', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Europe/Moscow', 'America/New_York', 'America/Los_Angeles', 'America/Sao_Paulo', 'Australia/Sydney'];
}

export function isValidZone(zone: string): boolean {
  try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return true; } catch { return false; }
}

/** wall-clock fields of instant t in zone */
export function wallClock(t: number, zone: string) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(t));
  const g = (k: string) => Number(parts.find((p) => p.type === k)?.value);
  return { y: g('year'), mo: g('month'), d: g('day'), h: g('hour') % 24, mi: g('minute'), s: g('second') };
}

/** UTC offset of zone at instant t, in minutes (e.g. +540 for Asia/Tokyo) */
export function offsetMinutes(t: number, zone: string): number {
  const w = wallClock(t, zone);
  return Math.round((Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s) - Math.floor(t / 1000) * 1000) / 60000);
}

export const fmtOffset = (m: number) => `${m < 0 ? '-' : '+'}${String(Math.floor(Math.abs(m) / 60)).padStart(2, '0')}:${String(Math.abs(m) % 60).padStart(2, '0')}`;

/** ISO string with the zone's offset at that instant, minute precision: 2026-12-24T18:00:00+09:00 */
export function isoInZone(t: number, zone: string): string {
  const w = wallClock(t, zone); const p = (n: number) => String(n).padStart(2, '0');
  return `${w.y}-${p(w.mo)}-${p(w.d)}T${p(w.h)}:${p(w.mi)}:00${fmtOffset(offsetMinutes(t, zone))}`;
}

/**
 * Converts a local wall time ("YYYY-MM-DDTHH:mm") in an IANA zone to an instant. Detects daylight-saving gaps
 * (time does not exist → error) and overlaps (time happens twice → earlier one chosen, with a note).
 */
export function localToInstant(local: string, zone: string): { iso: string; t: number; note?: string; overlap?: boolean } | { error: string; code: 'format' | 'zone' | 'gap' } {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local);
  if (!m) return { error: '日時の形式が正しくありません。', code: 'format' };
  if (!isValidZone(zone)) return { error: `タイムゾーン「${zone}」が見つかりません。`, code: 'zone' };
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  const offs = new Set([offsetMinutes(guess - 86400000, zone), offsetMinutes(guess, zone), offsetMinutes(guess + 86400000, zone)]);
  const hits = [...offs].map((o) => guess - o * 60000).filter((t) => { const w = wallClock(t, zone); return w.y === y && w.mo === mo && w.d === d && w.h === h && w.mi === mi; }).sort((a, b) => a - b);
  const uniq = [...new Set(hits)];
  if (!uniq.length) return { error: 'この時刻は夏時間の切り替えで存在しません（時計が進む時間帯）。別の時刻を選んでください。', code: 'gap' };
  const t = uniq[0];
  return { iso: isoInZone(t, zone), t, note: uniq.length > 1 ? '夏時間の終了でこの時刻は2回あります。早い方（夏時間側）を採用しました。' : undefined, overlap: uniq.length > 1 || undefined };
}

/** "2026-12-24 18:00 Asia/Tokyo (UTC+09:00) = 2026-12-24 09:00 UTC" */
export function describeInstant(iso: string, zone: string): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return iso;
  const z = isValidZone(zone) ? zone : 'UTC';
  const w = wallClock(t, z); const u = new Date(t); const p = (n: number) => String(n).padStart(2, '0');
  return `${w.y}-${p(w.mo)}-${p(w.d)} ${p(w.h)}:${p(w.mi)} ${z} (UTC${fmtOffset(offsetMinutes(t, z))}) = ${u.getUTCFullYear()}-${p(u.getUTCMonth() + 1)}-${p(u.getUTCDate())} ${p(u.getUTCHours())}:${p(u.getUTCMinutes())} UTC`;
}

/** is the zone observing a different offset now than in January/July (DST in effect somewhere in the year) */
export function dstInfo(zone: string, now = Date.now()): { observesDst: boolean; inDst: boolean } {
  const y = new Date(now).getUTCFullYear();
  const jan = offsetMinutes(Date.UTC(y, 0, 15), zone), jul = offsetMinutes(Date.UTC(y, 6, 15), zone), cur = offsetMinutes(now, zone);
  return { observesDst: jan !== jul, inDst: jan !== jul && cur === Math.max(jan, jul) };
}
