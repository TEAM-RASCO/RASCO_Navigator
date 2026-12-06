// Publishing Studio helpers (REV.05): public edit history and schedule conversion.
import type { NewsFile } from '../content/schema';
export { localToInstant, zoneOptions, describeInstant } from '../services/time';

/** Q15/Q170: append a public history entry to each edited, already-existing article (version increments). */
export function addHistory(news: NewsFile, editedIds: string[], summary: string, date: string): NewsFile {
  if (!editedIds.length) return news;
  return {
    ...news,
    articles: news.articles.map((a) => {
      if (!editedIds.includes(a.id)) return a;
      const h = a.history ?? [];
      const version = (h.length ? Math.max(...h.map((x) => x.version)) : 1) + 1;
      return { ...a, history: [...h, { version, date, summary: summary.slice(0, 200) || '内容を更新' }] };
    }),
  };
}
