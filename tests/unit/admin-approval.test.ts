// PHASE 05: PAT allowlist roles, approval rules, scheduled-time conversion, public history.
import { describe, expect, it } from 'vitest';
import { canApprove, roleOfLogin, summarizeChecks } from '../../src/admin/github';
import { addHistory } from '../../src/admin/publishing';
import { describeInstant, dstInfo, isoInZone, localToInstant, offsetMinutes } from '../../src/services/time';
import { isPublishedAt } from '../../src/content/schema';

const cfg = { allowedLogins: ['cartoon-gh', 'milo-admin'], founderLogin: 'cartoon-gh', approverLogins: ['milo-admin'] };

describe('PAT allowlist (08 §2)', () => {
  it('only Cartoon and Milo; case-insensitive; everybody else denied', () => {
    expect(roleOfLogin('Cartoon-GH', cfg)).toBe('founder');
    expect(roleOfLogin('milo-admin', cfg)).toBe('approver');
    expect(roleOfLogin('someone-else', cfg)).toBe('denied');
  });
  it('unconfigured allowlist: editor only (never approver/founder by accident)', () => {
    expect(roleOfLogin('anyone', { allowedLogins: [], founderLogin: null, approverLogins: [] })).toBe('editor');
  });
});

describe('approval rules (Q174/Q175/Q181, 08 §6)', () => {
  const own = { user: { login: 'milo-admin' } }, other = { user: { login: 'cartoon-gh' } };
  it('CI must succeed for every merge, emergency included', () => {
    expect(canApprove('founder', 'cartoon-gh', other, 'pending').ok).toBe(false);
    expect(canApprove('founder', 'cartoon-gh', other, 'failure', true).ok).toBe(false);
  });
  it('founder may self-approve; delegated approver may not; editor never', () => {
    expect(canApprove('founder', 'cartoon-gh', other, 'success').ok).toBe(true);
    expect(canApprove('approver', 'milo-admin', own, 'success')).toEqual({ ok: false, reason: 'self' });
    expect(canApprove('approver', 'milo-admin', other, 'success').ok).toBe(true);
    expect(canApprove('editor', 'x', other, 'success').ok).toBe(false);
  });
  it('emergency publishing is founder-only', () => {
    expect(canApprove('approver', 'milo-admin', other, 'success', true)).toEqual({ ok: false, reason: 'founder-only' });
    expect(canApprove('founder', 'cartoon-gh', other, 'success', true).ok).toBe(true);
  });
  it('check-run summary', () => {
    expect(summarizeChecks([], 0)).toBe('none');
    expect(summarizeChecks([{ status: 'in_progress', conclusion: null }], 1)).toBe('pending');
    expect(summarizeChecks([{ status: 'completed', conclusion: 'success' }, { status: 'completed', conclusion: 'failure' }], 2)).toBe('failure');
    expect(summarizeChecks([{ status: 'completed', conclusion: 'success' }, { status: 'completed', conclusion: 'skipped' }], 2)).toBe('success');
  });
});

describe('scheduling across time zones (Q168/Q169)', () => {
  it('converts local time in any IANA zone to an ISO instant with offset', () => {
    const r = localToInstant('2026-12-24T18:00', 'Asia/Tokyo');
    expect(r).toMatchObject({ iso: '2026-12-24T18:00:00+09:00' });
    expect(isPublishedAt({ publishAt: (r as { iso: string }).iso }, Date.parse('2026-12-24T09:00:00Z'))).toBe(true);
    expect(localToInstant('2026-07-01T12:00', 'America/New_York')).toMatchObject({ iso: '2026-07-01T12:00:00-04:00' });
    expect(localToInstant('2026-12-01T12:00', 'Asia/Kolkata')).toMatchObject({ iso: '2026-12-01T12:00:00+05:30' });
  });
  it('detects a daylight-saving gap and an ambiguous hour', () => {
    expect(localToInstant('2026-03-08T02:30', 'America/New_York')).toHaveProperty('error');
    const amb = localToInstant('2026-11-01T01:30', 'America/New_York');
    expect(amb).toMatchObject({ iso: '2026-11-01T01:30:00-04:00' });
    expect((amb as { note?: string }).note).toBeTruthy();
  });
  it('rejects unknown zones; describes instants with UTC', () => {
    expect(localToInstant('2026-12-24T18:00', 'Mars/Olympus')).toHaveProperty('error');
    expect(describeInstant('2026-12-24T18:00:00+09:00', 'Asia/Tokyo')).toBe('2026-12-24 18:00 Asia/Tokyo (UTC+09:00) = 2026-12-24 09:00 UTC');
    expect(offsetMinutes(Date.parse('2026-12-24T09:00:00Z'), 'Asia/Tokyo')).toBe(540);
    expect(isoInZone(Date.parse('2026-12-24T09:00:00Z'), 'UTC')).toBe('2026-12-24T09:00:00+00:00');
    expect(dstInfo('Asia/Tokyo').observesDst).toBe(false);
    expect(dstInfo('Europe/Paris').observesDst).toBe(true);
  });
});

describe('public edit history (Q15/Q170)', () => {
  it('appends a numbered entry only to edited existing articles', () => {
    const f = { schemaVersion: 1 as const, articles: [{ id: 'a', date: '2026-12-01', title: { ja: 'a' }, bodyHtml: '<p>a</p>' }, { id: 'b', date: '2026-12-01', title: { ja: 'b' }, bodyHtml: '<p>b</p>', history: [{ version: 2, date: '2026-12-02', summary: 'x' }] }] };
    const r = addHistory(f, ['a', 'b'], '誤字修正', '2026-12-06');
    expect(r.articles[0].history).toEqual([{ version: 2, date: '2026-12-06', summary: '誤字修正' }]);
    expect(r.articles[1].history?.at(-1)).toEqual({ version: 3, date: '2026-12-06', summary: '誤字修正' });
    expect(addHistory(f, [], 'x', 'y')).toBe(f);
  });
});
