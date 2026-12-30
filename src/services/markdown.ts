// Minimal, safe Markdown → structured blocks for wiki articles (no raw HTML is ever passed through).
import { safeHref } from './blogMarkdown';

export type Block = { type: 'h2' | 'h3' | 'p'; text: string } | { type: 'ul'; items: string[] } | { type: 'img'; src: string; alt: string; caption: string };
/** a picture on its own line: ![description](https://… "caption") */
export const IMAGE_LINE = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)$/;

export function parseMarkdown(md: string): Block[] {
  const out: Block[] = [];
  let para: string[] = [];
  let list: string[] | null = null;
  const flush = () => {
    if (para.length) { out.push({ type: 'p', text: para.join(' ') }); para = []; }
    if (list) { out.push({ type: 'ul', items: list }); list = null; }
  };
  for (const raw of md.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    const h = /^(#{2,3})\s+(.*)$/.exec(line);
    if (h) { flush(); out.push({ type: h[1].length === 2 ? 'h2' : 'h3', text: h[2] }); continue; }
    const im = IMAGE_LINE.exec(line);
    if (im) { flush(); const src = safeHref(im[2]); if (src) out.push({ type: 'img', src, alt: im[1], caption: im[3] ?? '' }); else if (im[1]) out.push({ type: 'p', text: im[1] }); continue; }
    const li = /^[-*]\s+(.*)$/.exec(line);
    if (li) { if (para.length) { out.push({ type: 'p', text: para.join(' ') }); para = []; } (list ??= []).push(li[1]); continue; }
    if (list) { out.push({ type: 'ul', items: list }); list = null; }
    para.push(line.replace(/^#\s+/, ''));
  }
  flush();
  return out;
}
