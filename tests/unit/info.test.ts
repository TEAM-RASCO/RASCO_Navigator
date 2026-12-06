// PHASE 04: search, related articles, calendar countdown, routes.
import { describe, expect, it } from 'vitest';
import { buildIndex, norm, search, suggest, type SearchDoc } from '../../src/services/search';
import { relatedArticles, type NewsArticle } from '../../src/content/schema';
import { daysUntil } from '../../src/pages/Info';
import { matchRoute } from '../../src/app/router';

const doc = (o: Partial<SearchDoc>): SearchDoc => ({ kind: 'news', id: 'x', to: '/news/x', title: '', body: '', date: null, ...o });

describe('search (Q192–Q198)', () => {
  it('partial, case/width-insensitive match; every term must match', () => {
    const docs = [doc({ id: 'a', title: 'ALMAZ ONLINE 開発レポート', body: 'サーバー更新' }), doc({ id: 'b', title: 'MODE CITY WARS', body: 'release' })];
    expect(search(docs, 'almaz').map((d) => d.id)).toEqual(['a']);
    expect(search(docs, 'ＡＬＭＡＺ').map((d) => d.id)).toEqual(['a']);
    expect(search(docs, 'almaz release')).toEqual([]);
    expect(search(docs, 'レポ').map((d) => d.id)).toEqual(['a']);
    expect(norm('Ｃａｆé')).toBe('cafe');
  });
  it('filters and sort orders', () => {
    const docs = [doc({ id: 'old', title: 'news a', date: '2026-01-01', category: 'official' }), doc({ id: 'new', title: 'news b', date: '2026-12-01', category: 'dev-blog' })];
    expect(search(docs, 'news', {}, 'newest').map((d) => d.id)).toEqual(['new', 'old']);
    expect(search(docs, 'news', {}, 'oldest').map((d) => d.id)).toEqual(['old', 'new']);
    expect(search(docs, 'news', { category: 'dev-blog' }).map((d) => d.id)).toEqual(['new']);
    expect(search(docs, 'news', { from: '2026-06-01' }).map((d) => d.id)).toEqual(['new']);
  });
  it('index uses the selected language text and includes games and pages; suggestions while typing', () => {
    const ja = buildIndex('ja'), en = buildIndex('en');
    expect(ja.some((d) => d.kind === 'game' && d.id === 'almaz-online')).toBe(true);
    expect(ja.find((d) => d.id === 'settings' && d.kind === 'page')?.title).toBe('設定');
    expect(en.find((d) => d.id === 'settings' && d.kind === 'page')?.title).toBe('Settings');
    expect(suggest(ja, 'alm')[0]?.id).toBe('almaz-online');
  });
  it('scheduled articles are not in the index before their time', () => {
    const idx = buildIndex('ja', Date.parse('2000-01-01'));
    expect(idx.filter((d) => d.kind === 'news').every((d) => (d.date ?? '') <= '2000-01-01')).toBe(true);
  });
});

describe('related articles (Q147)', () => {
  const a = (id: string, o: Partial<NewsArticle> = {}): NewsArticle => ({ id, date: '2026-12-01', title: { ja: id }, bodyHtml: '<p>x</p>', ...o });
  it('manual first, then shared game > tag > category', () => {
    const me = a('me', { relatedIds: ['m'], gameIds: ['g'], tags: ['t'], category: 'official' });
    const all = [me, a('m', { category: 'press' }), a('cat', { category: 'official' }), a('tag', { tags: ['t'], category: 'press' }), a('game', { gameIds: ['g'], category: 'press' }), a('none', { category: 'press' })];
    expect(relatedArticles(me, all).map((x) => x.id)).toEqual(['m', 'game', 'tag', 'cat']);
  });
});

describe('calendar and routes', () => {
  it('countdown in whole local days', () => {
    expect(daysUntil('2026-12-10', new Date(2026, 11, 6, 23, 0))).toBe(4);
    expect(daysUntil('2026-12-06', new Date(2026, 11, 6, 1, 0))).toBe(0);
  });
  it('new info routes', () => {
    for (const n of ['search', 'calendar', 'network', 'archive', 'updates', 'authors']) expect(matchRoute(`/${n}`).name).toBe(n);
    expect(matchRoute('/authors/cartoon')).toEqual({ name: 'author', id: 'cartoon' });
    expect(matchRoute('/search?q=almaz').name).toBe('search');
  });
});
