import { describe, expect, it } from 'vitest';
import { blogPlainText, parseBlog, parseInline, safeHref } from '../../src/services/blogMarkdown';
import { archiveOf, defaultSlug, filterPosts, neighbours, paginate, readingMinutes, tagsOf, type BlogPost } from '../../src/services/blog';
import { matchRoute } from '../../src/app/router';

const post = (id: string, at: string, tags: string[] = [], body = 'x'): BlogPost => ({ id, blog_id: 'cartoon', slug: id, title: `T ${id}`, body_md: body, tags, mood: null, published_at: at, updated_at: at, author_snapshot: null });

describe('blog markdown is safe', () => {
  it('never passes javascript: or data: links', () => {
    expect(safeHref('javascript:alert(1)')).toBeNull();
    expect(safeHref('data:text/html,x')).toBeNull();
    expect(safeHref('//evil.example')).toBeNull();
    expect(safeHref('http://plain.example')).toBeNull();
    expect(safeHref('https://teamrasco.website/x')).toBe('https://teamrasco.website/x');
    expect(safeHref('/games')).toBe('/games');
    expect(parseInline('[a](javascript:alert(1))')).toEqual([{ t: 'text', v: 'a' }, { t: 'text', v: ')' }]);
  });
  it('keeps raw HTML as text', () => {
    const b = parseBlog('<script>alert(1)</script>');
    expect(b).toEqual([{ t: 'p', c: [{ t: 'text', v: '<script>alert(1)</script>' }] }]);
  });
  it('parses the diary subset', () => {
    const b = parseBlog('# 見出し\n\n今日は**眠い**。\n二行目\n\n> 引用\n\n- a\n- b\n\n```\ncode\n```\n\n---\n\n![猫](https://e.example/c.png)');
    expect(b.map((x) => x.t)).toEqual(['h1', 'p', 'quote', 'ul', 'pre', 'hr', 'img']);
    const p = b[1] as { t: 'p'; c: { t: string }[] };
    expect(p.c.map((x) => x.t)).toContain('br');
    expect(p.c.map((x) => x.t)).toContain('b');
  });
  it('drops an image with an unsafe source', () => {
    expect(parseBlog('![x](javascript:1)').some((x) => x.t === 'img')).toBe(false);
  });
  it('plain text strips markup', () => {
    expect(blogPlainText('# A\n**b** [c](https://x.example)')).toMatch(/A\s+b c/);
  });
});

describe('blog archive helpers', () => {
  const posts = [post('c', '2026-12-20T10:00:00Z', ['dev']), post('b', '2026-11-30T16:00:00Z', ['dev', 'life']), post('a', '2025-01-01T00:00:00Z', ['life'])];
  it('groups by Tokyo month, newest first', () => {
    const a = archiveOf(posts);
    expect(a.map((y) => y.year)).toEqual(['2026', '2025']);
    // 2026-11-30T16:00Z is 2026-12-01 in Tokyo
    expect(a[0].months).toEqual([{ month: '2026-12', count: 2 }]);
  });
  it('counts tags', () => { expect(tagsOf(posts)).toEqual([{ tag: 'dev', count: 2 }, { tag: 'life', count: 2 }]); });
  it('filters by tag, month and text', () => {
    expect(filterPosts(posts, { tag: 'life' }).map((p) => p.id)).toEqual(['b', 'a']);
    expect(filterPosts(posts, { month: '2025-01' }).map((p) => p.id)).toEqual(['a']);
    expect(filterPosts(posts, { q: 't c' }).map((p) => p.id)).toEqual(['c']);
  });
  it('paginates and clamps', () => {
    const l = Array.from({ length: 23 }, (_, i) => i);
    expect(paginate(l, 3)).toEqual({ items: [20, 21, 22], page: 3, pages: 3 });
    expect(paginate(l, 99).page).toBe(3);
    expect(paginate([], 1)).toEqual({ items: [], page: 1, pages: 1 });
  });
  it('finds newer / older', () => {
    expect(neighbours(posts, 'b')).toEqual({ newer: posts[0], older: posts[2] });
    expect(neighbours(posts, 'zz')).toEqual({ newer: null, older: null });
  });
  it('reading time and default slug', () => {
    expect(readingMinutes('あ'.repeat(1500))).toBe(3);
    expect(readingMinutes('')).toBe(1);
    expect(defaultSlug(['2026-12-21-1'], new Date('2026-12-21T03:00:00Z'))).toBe('2026-12-21-2');
  });
});

describe('blog routes', () => {
  it('resolves blog paths', () => {
    expect(matchRoute('/blog').name).toBe('blogs');
    expect(matchRoute('/blog/hita')).toMatchObject({ name: 'blog', id: 'hita' });
    expect(matchRoute('/blog/hita/archive')).toMatchObject({ name: 'blogArchive', id: 'hita' });
    expect(matchRoute('/blog/cartoon/2026-12-21-1')).toMatchObject({ name: 'blogPost', id: 'cartoon', slug: '2026-12-21-1' });
  });
});

import { firstViewThisSession, isReactionSummary, setReaction, trackingRefused } from '../../src/services/reactions';
describe('reactions and view counts', () => {
  it('validates summaries', () => {
    expect(isReactionSummary({ counts: { like: 1, cheer: 0, excited: 0, wow: 2 }, mine: ['like'] })).toBe(true);
    expect(isReactionSummary({ counts: { like: -1, cheer: 0, excited: 0, wow: 0 }, mine: [] })).toBe(false);
    expect(isReactionSummary({ counts: { like: 1, cheer: 0, excited: 0, wow: 0 }, mine: ['hate'] })).toBe(false);
  });
  it('respects Do Not Track and Global Privacy Control', () => {
    expect(trackingRefused({ doNotTrack: '1' })).toBe(true);
    expect(trackingRefused({ globalPrivacyControl: true } as Navigator)).toBe(true);
    expect(trackingRefused({})).toBe(false);
  });
  it('counts a page once per tab session', () => {
    const m = new Map<string, string>();
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    expect(firstViewThisSession('/news/a', store)).toBe(true);
    expect(firstViewThisSession('/news/a', store)).toBe(false);
    expect(firstViewThisSession('/news/b', store)).toBe(true);
  });
  it('reports disabled anonymous sign-in as unavailable, and rate limits', async () => {
    const mk = (signErr: unknown, rpcErr: unknown) => async () => ({
      auth: { getSession: async () => ({ data: { session: null } }), signInAnonymously: async () => ({ error: signErr as null }) },
      rpc: async () => ({ data: null, error: rpcErr as null }),
    });
    expect(await setReaction(mk({ code: 'anonymous_provider_disabled', message: 'Anonymous sign-ins are disabled' }, null), 'news', 'a', 'like', true)).toEqual({ ok: false, reason: 'unavailable' });
    expect(await setReaction(mk(null, { code: '54000', message: 'rate limited' }), 'news', 'a', 'like', true)).toEqual({ ok: false, reason: 'limited' });
  });
});

import { moveTo, normalizeLayout, snapHeight } from '../../src/ui/layout';
describe('panel drag & resize (Q24/Q46)', () => {
  it('drops a panel onto another position', () => {
    expect(moveTo(['a', 'b', 'c', 'd'], 'a', 'c')).toEqual(['b', 'c', 'a', 'd']);
    expect(moveTo(['a', 'b', 'c', 'd'], 'd', 'b')).toEqual(['a', 'd', 'b', 'c']);
    expect(moveTo(['a', 'b'], 'a', 'zz')).toEqual(['a', 'b']);
  });
  it('snaps heights to the grid and drops bad stored values', () => {
    expect(snapHeight(415)).toBe(10);
    expect(snapHeight(10)).toBe(4);
    expect(normalizeLayout({ heights: { a: 8, b: 2, c: 'x', zz: 9 } }, ['a', 'b', 'c']).heights).toEqual({ a: 8 });
  });
});

import fs from 'node:fs';
import { APPLY_FILE, applySql } from '../../scripts/build-apply.mjs';
describe('one-paste SQL file', () => {
  it('is generated from the migrations and up to date (node scripts/build-apply.mjs)', () => {
    expect(fs.readFileSync(APPLY_FILE, 'utf8')).toBe(applySql());
    for (const m of ['20261220000100_milo_access_removed', '20261220000200_blogs', '20261221000100_reactions_views', '20261231000100_profiles_media_site'])
      expect(applySql().includes(fs.readFileSync(`supabase/migrations/${m}.sql`, 'utf8').trim())).toBe(true);
  });
});
