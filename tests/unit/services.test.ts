import { describe, expect, it, vi } from 'vitest';
import { sanitizeHtml } from '../../src/services/sanitize';
import { parseMarkdown } from '../../src/services/markdown';
import { createVoteAdapter, HttpVoteAdapter, UnconfiguredVoteAdapter } from '../../src/services/votes';
import { loadPrefs, shouldShowStartup, defaultPrefs } from '../../src/app/prefs';
import { matchRoute } from '../../src/app/router';
import { greetingKey } from '../../src/ui/Startup';

describe('sanitizeHtml', () => {
  it('removes scripts, handlers and unsafe URLs; keeps rich text', () => {
    const out = sanitizeHtml('<p onclick="x()">Hi <strong>there</strong><script>alert(1)</script></p><a href="javascript:alert(1)">bad</a><a href="https://example.com">ok</a><img src="data:image/png;base64,AAA" onerror="x"><iframe src="https://e.com"></iframe><video src="/v.mp4" autoplay></video>');
    expect(out).not.toMatch(/script|onclick|onerror|javascript:|data:|iframe|autoplay/);
    expect(out).toContain('<strong>there</strong>');
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).toContain('controls');
  });
  it('unwraps unknown tags but keeps their text', () => expect(sanitizeHtml('<marquee>text</marquee>')).toBe('text'));
});

describe('markdown', () => {
  it('headings, paragraphs, lists — no raw HTML', () => {
    expect(parseMarkdown('## A\n\nline one\nline two\n\n- x\n- y\n\n<b>raw</b>')).toEqual([
      { type: 'h2', text: 'A' }, { type: 'p', text: 'line one line two' }, { type: 'ul', items: ['x', 'y'] }, { type: 'p', text: '<b>raw</b>' },
    ]);
  });
});

describe('votes', () => {
  it('unconfigured adapter never fakes success', async () => {
    const a = createVoteAdapter(null);
    expect(a).toBeInstanceOf(UnconfiguredVoteAdapter);
    expect(a.available).toBe(false);
    expect(await a.set('x', 'strong')).toEqual({ ok: false, reason: 'unavailable' });
  });
  it('http adapter validates server responses', async () => {
    const good = vi.fn(async () => new Response(JSON.stringify({ normal: 3, strong: 1, mine: 'strong' }), { status: 200 }));
    const a = new HttpVoteAdapter('https://votes.example/api/', good as unknown as typeof fetch);
    expect(await a.set('meridian-blue-christmas', 'strong')).toEqual({ ok: true, summary: { normal: 3, strong: 1, mine: 'strong' } });
    expect((good.mock.calls[0] as unknown as [string, RequestInit])[0]).toBe('https://votes.example/api/games/meridian-blue-christmas/interest');
    const bad = new HttpVoteAdapter('https://v', (async () => new Response(JSON.stringify({ normal: -1, strong: 'x' }))) as unknown as typeof fetch);
    expect(await bad.get('a')).toEqual({ ok: false, reason: 'error' });
    const down = new HttpVoteAdapter('https://v', (async () => { throw new Error('net'); }) as unknown as typeof fetch);
    expect(await down.get('a')).toEqual({ ok: false, reason: 'error' });
  });
});

describe('preferences and startup', () => {
  it('invalid stored values fall back to defaults', () => {
    const p = loadPrefs({ getItem: () => JSON.stringify({ theme: 'hacker', locale: 'xx', volume: 5, startup: 'daily' }) }, ['ko']);
    expect(p.theme).toBe('navigator-blue'); expect(p.locale).toBe('ko'); expect(p.volume).toBe(0.5); expect(p.startup).toBe('daily');
    expect(defaultPrefs([]).sound).toBe(false); // muted by default
  });
  it('startup: every visit / once a day; cannot be turned off', () => {
    const none = { getItem: () => null };
    expect(shouldShowStartup('every', none, none)).toBe(true);
    expect(shouldShowStartup('every', { getItem: () => '1' }, none)).toBe(false);
    const d = new Date(2026, 11, 12, 9);
    expect(shouldShowStartup('daily', none, { getItem: () => '2026-12-12' }, d)).toBe(false);
    expect(shouldShowStartup('daily', none, { getItem: () => '2026-12-11' }, d)).toBe(true);
    // a stored 'never' (from before the startup became mandatory) is read as 'daily'
    expect(loadPrefs({ getItem: () => JSON.stringify({ startup: 'never' }) }, ['ja']).startup).toBe('daily');
  });
  it('greeting follows local hour', () => {
    expect(greetingKey(7)).toBe('greet.morning'); expect(greetingKey(13)).toBe('greet.day');
    expect(greetingKey(19)).toBe('greet.evening'); expect(greetingKey(2)).toBe('greet.night');
  });
});

describe('router', () => {
  it('maps deep links', () => {
    expect(matchRoute('/')).toEqual({ name: 'home' });
    expect(matchRoute('/games/almaz-online/')).toEqual({ name: 'game', id: 'almaz-online' });
    expect(matchRoute('/news/abc')).toEqual({ name: 'article', id: 'abc' });
    expect(matchRoute('/settings')).toEqual({ name: 'settings' });
    expect(matchRoute('/games/<script>').name).toBe('notFound');
    expect(matchRoute('/nope').name).toBe('notFound');
  });
});
