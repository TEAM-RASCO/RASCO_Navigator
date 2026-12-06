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

const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Q231: plain paragraphs (blank-line separated) → escaped <p> HTML for the optional English body */
export function paragraphsToHtml(text: string): string {
  return text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
}
/** inverse of paragraphsToHtml (for editing) */
export function htmlToParagraphs(html: string): string {
  return html.split(/<\/p>/).map((p) => p.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]*>/g, '').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim()).filter(Boolean).join('\n\n');
}
