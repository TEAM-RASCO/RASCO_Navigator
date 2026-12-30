import { describe, expect, it } from 'vitest';
import { ARTICLE_BLOCK_TYPES, blocksToMarkdown, markdownToBlocks } from '../../src/admin/blocks';
import { authors, catalog } from '../../src/content';
import { setTextOverrides, translate } from '../../src/i18n';
import { communityLink } from '../../src/services/community';
import { mergeLinks } from '../../src/services/entries';
import { cropRect, fileUrl } from '../../src/services/files';
import { parseMarkdown } from '../../src/services/markdown';
import { findAuthor, matchProfile, profilePageId, viewOf, type LiveProfile } from '../../src/services/profiles';
import { buildIndex } from '../../src/services/search';
import { samePlaceholders, toOverrides } from '../../src/services/uiTexts';
import { SERVICES as SUPPORT_GAMES } from '../../src/services/support';
import { clampWin, closeTab, MAX_WINDOWS, openTab, openWindow, restore, topZ, type Win } from '../../src/ui/Windows';
import { fromLocal, toLocal } from '../../src/staff/Entries';
import { safeError } from '../../src/ui/ErrorScreen';

const live = (p: Partial<LiveProfile>): LiveProfile => ({ author_id: 'x', staff_code: 'RASCO-000009', display_name: 'New Name', title_label: null, team: null, bio: null, languages: [], profile_url: null, ...p });
const founder = authors.authors.find((a) => a.id === 'cartoon')!;

describe('profiles', () => {
  it('a profile belongs to an author page by site_id first, by equal name only without one', () => {
    const list = [live({ display_name: founder.displayName, site_id: 'someone-else' }), live({ site_id: founder.id })];
    expect(matchProfile(list, founder)?.display_name).toBe('New Name');
    expect(matchProfile([live({ display_name: ` ${founder.displayName.toUpperCase()} ` })], founder)).not.toBeNull();
    expect(matchProfile([live({})], founder)).toBeNull();
  });
  it('shows the current profile name, and the official one without a profile', () => {
    expect(viewOf(founder, [live({ site_id: founder.id })]).name).toBe('New Name');
    expect(viewOf(founder, []).name).toBe(founder.displayName);
  });
  it('staff without an entry in authors.json get a page under the staff number', () => {
    const p = live({});
    expect(profilePageId(p)).toBe('rasco-000009');
    expect(findAuthor('rasco-000009', [p])?.name).toBe('New Name');
    expect(findAuthor('rasco-000008', [p])).toBeNull();
  });
  it('search finds a person under the current name', () => {
    const doc = buildIndex('ja', undefined, [live({ site_id: founder.id })]).find((d) => d.kind === 'author' && d.id === founder.id)!;
    expect(doc.title).toBe('New Name');
  });
});

describe('files', () => {
  it('only addresses of the two buckets', () => {
    expect(fileUrl('avatars/a/b.webp', 'https://x.test/')).toBe('https://x.test/storage/v1/object/public/avatars/a/b.webp');
    for (const bad of ['other/a/b.webp', 'avatars/../x.webp', 'avatars/a/b.svg', 'https://evil.test/a.png', '', null]) expect(fileUrl(bad, 'https://x.test')).toBeNull();
  });
  it('the crop never leaves the picture', () => {
    for (const c of [{ x: 0, y: 0, zoom: 1 }, { x: 1, y: 1, zoom: 3 }, { x: 0.5, y: 0.5, zoom: 99 }]) {
      const r = cropRect(600, 400, 1, c);
      expect(r.sx).toBeGreaterThanOrEqual(0); expect(r.sy).toBeGreaterThanOrEqual(0);
      expect(r.sx + r.sw).toBeLessThanOrEqual(600.001); expect(r.sy + r.sh).toBeLessThanOrEqual(400.001);
      expect(r.sw / r.sh).toBeCloseTo(1);
    }
  });
});

describe('community links', () => {
  const none = { published: [], closed: null };
  it('ALMAZ ONLINE is closed before and after the database knows it; a closed one never shows a link', () => {
    expect(communityLink('almaz-online', none, { 'almaz-online': 'https://discord.gg/abc' })).toEqual({ state: 'closed' });
    expect(communityLink('almaz-online', { published: [{ key: 'game:almaz-online', url: 'https://discord.gg/abc' }], closed: ['game:almaz-online'] }, {})).toEqual({ state: 'closed' });
  });
  it('reopened by the staff: the new link counts, or "not open yet" without one', () => {
    expect(communityLink('almaz-online', { published: [{ key: 'game:almaz-online', url: 'https://discord.gg/abc' }], closed: [] }, {})).toEqual({ state: 'open', url: 'https://discord.gg/abc' });
    expect(communityLink('almaz-online', { published: [], closed: [] }, {})).toEqual({ state: 'unset' });
  });
  it('other works stay "not open yet"', () => expect(communityLink('demesne-online-wars', none, {})).toEqual({ state: 'unset' }));
  it('staff links replace the build settings; anything unsafe is dropped', () => {
    const base = { email: null, contactForm: 'https://a.test/f', feedbackForm: null, donate: null, securityForm: null };
    const m = mergeLinks(base, [{ id: 'contact-form', data: { value: 'javascript:alert(1)' } }, { id: 'donate', data: { value: 'https://b.test/' } }, { id: 'email', data: { value: 'x@y.test' } }]);
    expect(m).toEqual({ ...base, donate: 'https://b.test/', email: 'x@y.test' });
  });
});

describe('interface text corrections', () => {
  it('replace the built-in text; wrong keys, languages and placeholders are ignored', () => {
    const o = toOverrides([{ locale: 'ja', key: 'archive.title', value: '保管庫' }, { locale: 'ja', key: 'nope', value: 'x' }, { locale: 'xx', key: 'archive.title', value: 'x' }, { locale: 'ja', key: 'author.pictureOf', value: '画像' }]);
    expect(o).toEqual({ ja: { 'archive.title': '保管庫' } });
    setTextOverrides(o); expect(translate('ja', 'archive.title')).toBe('保管庫');
    setTextOverrides({}); expect(translate('ja', 'archive.title')).toBe('アーカイブ');
    expect(samePlaceholders('{n} of {total}', '全 {total} 件中 {n}')).toBe(true);
  });
});

describe('pictures in articles', () => {
  it('markdown ↔ blocks keep a picture; unsafe addresses become text', () => {
    const md = '段落\n\n![赤と青](https://x.test/a.webp "説明")\n\n## 見出し';
    expect(blocksToMarkdown(markdownToBlocks(md))).toBe(md);
    expect(parseMarkdown(md)[1]).toEqual({ type: 'img', src: 'https://x.test/a.webp', alt: '赤と青', caption: '説明' });
    expect(parseMarkdown('![x](javascript:alert(1))').some((b) => b.type === 'img')).toBe(false);
    expect(parseMarkdown('![x](http://x.test/a.png)')).toEqual([{ type: 'p', text: 'x' }]);
    expect(ARTICLE_BLOCK_TYPES).toContain('image');
  });
});

describe('in-site windows', () => {
  const vw = 1280, vh = 800;
  it('open, tab, close; the last tab closes the window', () => {
    let l = openWindow([], '/games', vw, vh); l = openTab(l, l[0].id, '/wiki');
    expect(l[0].tabs.map((t) => t.path)).toEqual(['/games', '/wiki']); expect(l[0].active).toBe(l[0].tabs[1].id);
    l = closeTab(l, l[0].id, l[0].tabs[1].id); expect(l[0].active).toBe(l[0].tabs[0].id);
    expect(closeTab(l, l[0].id, l[0].tabs[0].id)).toEqual([]);
  });
  it('a full screen of windows opens a tab in the front one', () => {
    let l: Win[] = []; for (let i = 0; i < MAX_WINDOWS + 1; i++) l = openWindow(l, `/p${i}`, vw, vh);
    expect(l.length).toBe(MAX_WINDOWS); expect(l.reduce((n, w) => n + w.tabs.length, 0)).toBe(MAX_WINDOWS + 1); expect(topZ(l)).toBeGreaterThan(MAX_WINDOWS);
  });
  it('the title bar stays reachable', () => {
    for (const x of [-5000, 5000]) for (const y of [-5000, 5000]) { const c = clampWin({ x, y, w: 700, h: 500 }, vw, vh); expect(c.x + c.w).toBeGreaterThanOrEqual(80); expect(c.x).toBeLessThanOrEqual(vw - 80); expect(c.y).toBeGreaterThanOrEqual(0); expect(c.y).toBeLessThanOrEqual(vh - 44); }
  });
  it('restores only usable windows of the own site', () => {
    const good = openWindow([], '/games', vw, vh);
    expect(restore(JSON.stringify(good), vw, vh)[0].tabs[0].path).toBe('/games');
    expect(restore(JSON.stringify([{ ...good[0], tabs: [{ id: 'a', path: '//evil.test' }, { id: 'b', path: 'https://evil.test' }] }]), vw, vh)).toEqual([]);
    expect(restore('nonsense', vw, vh)).toEqual([]);
  });
});

it('support form offers every work in development, the site and "other"', () => {
  for (const g of catalog.games.filter((x) => x.status !== 'halted')) expect(SUPPORT_GAMES).toContain(g.id);
});
it('date-time fields keep the moment', () => { const iso = '2026-12-30T01:23:00.000Z'; expect(fromLocal(toLocal(iso))).toBe(iso); expect(toLocal('')).toBe(''); expect(fromLocal('')).toBe(''); });
it('error details contain no addresses or tokens', () => expect(safeError(new Error(`x https://a.test/?k=1 ${'a'.repeat(40)}`))).toBe('x [url] […]'));
