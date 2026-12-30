// Blogs (team blog + one personal blog per founder). Public data comes from two read-only Supabase views
// (public_blogs, published_blog_posts); drafts never reach the browser. The last good result is cached in
// localStorage so the archive stays readable offline (marked as cached).
import { useEffect, useState } from 'react';
import { publicClient, supabaseConfigured } from './supabase';
import { blogPlainText } from './blogMarkdown';

export interface BlogInfo { id: string; kind: 'team' | 'personal'; title: string; title_en: string | null; description: string | null; description_en: string | null; sort: number; owner?: BlogAuthor | null }
/** the writer's profile as it is now (not as it was when the post was published) */
export interface BlogAuthor { author_id?: string; display_name?: string; title_label?: string | null; avatar_path?: string | null }
export interface BlogPost {
  id: string; blog_id: string; slug: string; title: string; body_md: string; tags: string[]; mood: string | null;
  published_at: string; updated_at: string; author_snapshot: BlogAuthor | null;
}
export interface BlogData { blogs: BlogInfo[]; posts: BlogPost[]; fetchedAt: string; fromCache: boolean }

/** used when the backend is not configured or unreachable and nothing is cached: the three blogs still exist */
export const DEFAULT_BLOGS: BlogInfo[] = [
  { id: 'team', kind: 'team', title: 'TEAM RASCO 開発ブログ', title_en: 'TEAM RASCO Dev Blog', description: '運営・開発スタッフ（管理者）の共同ブログ。開発の様子、作業の記録、考えていること。', description_en: 'The shared blog of the TEAM RASCO staff: what we are building, how it goes, what we think about.', sort: 0 },
  { id: 'cartoon', kind: 'personal', title: 'Cartoon のブログ', title_en: "Cartoon's blog", description: 'Founder・Cartoon の個人ブログ。開発の葛藤から日々のことまで。', description_en: 'Personal blog of Cartoon, founder of TEAM RASCO.', sort: 1 },
  { id: 'hita', kind: 'personal', title: 'HITA のブログ', title_en: "HITA's blog", description: 'Co-Founder・HITA の個人ブログ。', description_en: 'Personal blog of HITA, co-founder of TEAM RASCO.', sort: 2 },
];
/** authors.json id of a personal blog's owner */
export const BLOG_OWNER: Record<string, string> = { cartoon: 'cartoon', hita: 'hita', team: 'team-rasco' };

const CACHE_KEY = 'rasco-blog-v1';
let inflight: Promise<BlogData> | null = null;

export function fetchBlogData(force = false): Promise<BlogData> {
  if (inflight && !force) return inflight;
  inflight = (async () => {
    let cached: BlogData | null = null;
    try { cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as BlogData | null; } catch { /* ignore */ }
    if (!supabaseConfigured) return { blogs: DEFAULT_BLOGS, posts: [], fetchedAt: '', fromCache: false };
    try {
      const c = await publicClient()!;
      const [b, p] = await Promise.all([
        c.from('public_blogs').select('*').order('sort'),
        c.from('published_blog_posts').select('id, blog_id, slug, title, body_md, tags, mood, published_at, updated_at, author_snapshot').order('published_at', { ascending: false }).limit(5000),
      ]);
      if (b.error || p.error || !Array.isArray(b.data) || !Array.isArray(p.data)) throw b.error ?? p.error ?? new Error('bad response');
      const data: BlogData = { blogs: (b.data as BlogInfo[]).length ? (b.data as BlogInfo[]) : DEFAULT_BLOGS, posts: p.data as BlogPost[], fetchedAt: new Date().toISOString(), fromCache: false };
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch { /* storage full */ }
      return data;
    } catch {
      return cached ? { ...cached, fromCache: true } : { blogs: DEFAULT_BLOGS, posts: [], fetchedAt: '', fromCache: true };
    }
  })();
  return inflight;
}

/** name of a personal blog's writer: the current profile, else the official author record */
export const ownerName = (b: BlogInfo, official: string | undefined) => b.owner?.display_name ?? official ?? 'TEAM RASCO';

export function useBlogData(): { data: BlogData | null; loading: boolean } {
  const [data, setData] = useState<BlogData | null>(null);
  useEffect(() => { let on = true; void fetchBlogData().then((d) => { if (on) setData(d); }); return () => { on = false; }; }, []);
  return { data, loading: data === null };
}

// ------------------------------------------------------------------ pure helpers (unit tested)
export const monthKey = (iso: string, tz = 'Asia/Tokyo') => {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit' }).formatToParts(new Date(iso));
  return `${p.find((x) => x.type === 'year')!.value}-${p.find((x) => x.type === 'month')!.value}`;
};

/** archive: years (newest first) → months (newest first) → count */
export function archiveOf(posts: BlogPost[], tz?: string): { year: string; total: number; months: { month: string; count: number }[] }[] {
  const by = new Map<string, Map<string, number>>();
  for (const p of posts) {
    const k = monthKey(p.published_at, tz); const y = k.slice(0, 4);
    const m = by.get(y) ?? new Map<string, number>(); m.set(k, (m.get(k) ?? 0) + 1); by.set(y, m);
  }
  return [...by.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([year, m]) => ({
    year, total: [...m.values()].reduce((s, n) => s + n, 0),
    months: [...m.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([month, count]) => ({ month, count })),
  }));
}

export function tagsOf(posts: BlogPost[]): { tag: string; count: number }[] {
  const m = new Map<string, number>();
  for (const p of posts) for (const t of p.tags ?? []) m.set(t, (m.get(t) ?? 0) + 1);
  return [...m.entries()].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export interface BlogQuery { tag?: string | null; month?: string | null; q?: string | null; page?: number }
export function filterPosts(posts: BlogPost[], f: BlogQuery, tz?: string): BlogPost[] {
  const q = f.q?.trim().toLowerCase();
  return posts.filter((p) => (!f.tag || p.tags?.includes(f.tag)) && (!f.month || monthKey(p.published_at, tz) === f.month)
    && (!q || p.title.toLowerCase().includes(q) || blogPlainText(p.body_md).toLowerCase().includes(q) || p.tags?.some((t) => t.includes(q))));
}

export const PAGE_SIZE = 10;
export function paginate<T>(list: T[], page: number, size = PAGE_SIZE): { items: T[]; page: number; pages: number } {
  const pages = Math.max(1, Math.ceil(list.length / size));
  const p = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  return { items: list.slice((p - 1) * size, p * size), page: p, pages };
}

/** posts are sorted newest first: "newer" is the previous index, "older" the next */
export function neighbours(posts: BlogPost[], id: string): { newer: BlogPost | null; older: BlogPost | null } {
  const i = posts.findIndex((p) => p.id === id);
  return { newer: i > 0 ? posts[i - 1] : null, older: i >= 0 && i < posts.length - 1 ? posts[i + 1] : null };
}

/** reading time: ~500 Japanese characters or ~220 English words per minute */
export function readingMinutes(md: string): number {
  const t = blogPlainText(md);
  const cjk = (t.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g) ?? []).length;
  const words = t.replace(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g, ' ').split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(cjk / 500 + words / 220));
}

export function excerpt(md: string, n = 160): string {
  const t = blogPlainText(md);
  return t.length > n ? `${t.slice(0, n)}…` : t;
}

/** default slug for a new post: date + counter (stable, readable, never empty) */
export function defaultSlug(existing: string[], now = new Date()): string {
  const d = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  let n = 1; while (existing.includes(`${d}-${n}`)) n++;
  return `${d}-${n}`;
}
