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
