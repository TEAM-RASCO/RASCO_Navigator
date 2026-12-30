// Block model for the admin editor. News blocks serialize to safe HTML (bodyHtml); wiki blocks to Markdown.
// Inline formatting: **bold** and [label](https://… or /path). Everything else is escaped.

import { IMAGE_LINE } from '../services/markdown';

export type Block =
  | { id: string; type: 'p' | 'h2' | 'h3' | 'quote'; text: string }
  | { id: string; type: 'ul'; items: string[] }
  | { id: string; type: 'image'; src: string; alt: string; caption: string; width: number; height: number }
  | { id: string; type: 'video' | 'audio'; src: string; caption: string }
  | { id: string; type: 'file'; href: string; label: string };
export type BlockType = Block['type'];

export const NEWS_BLOCK_TYPES: BlockType[] = ['p', 'h2', 'h3', 'ul', 'quote', 'image', 'video', 'audio', 'file'];
export const WIKI_BLOCK_TYPES: BlockType[] = ['p', 'h2', 'h3', 'ul'];
/** articles written in the staff console (Supabase): pictures come from the shared media library */
export const ARTICLE_BLOCK_TYPES: BlockType[] = [...WIKI_BLOCK_TYPES, 'image'];

let seq = 0;
export const newId = () => `b${Date.now().toString(36)}${(seq++).toString(36)}`;

export function emptyBlock(type: BlockType): Block {
  const id = newId();
  switch (type) {
    case 'ul': return { id, type, items: [''] };
    case 'image': return { id, type, src: '', alt: '', caption: '', width: 0, height: 0 };
    case 'video': case 'audio': return { id, type, src: '', caption: '' };
    case 'file': return { id, type, href: '', label: '' };
    default: return { id, type, text: '' };
  }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
export const safeUrl = (u: string) => /^https:\/\/[^\s"'<>]+$/.test(u) || /^\/(?!\/)[^\s"'<>]*$/.test(u);

/** escape, then apply **bold** and [label](url) with safe URLs only */
export function inline(text: string): string {
  let s = esc(text);
  s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, label: string, url: string) => {
    const raw = url.replace(/&amp;/g, '&');
    return safeUrl(raw) ? `<a href="${esc(raw)}">${label}</a>` : m;
  });
  return s;
}

export function blocksToHtml(blocks: Block[]): string {
  return blocks.map((b) => {
    switch (b.type) {
      case 'p': return b.text.trim() ? `<p>${inline(b.text).replace(/\n/g, '<br>')}</p>` : '';
      case 'h2': case 'h3': return b.text.trim() ? `<${b.type}>${inline(b.text)}</${b.type}>` : '';
      case 'quote': return b.text.trim() ? `<blockquote>${inline(b.text)}</blockquote>` : '';
      case 'ul': { const items = b.items.filter((i) => i.trim()); return items.length ? `<ul>${items.map((i) => `<li>${inline(i)}</li>`).join('')}</ul>` : ''; }
      case 'image': return b.src && safeUrl(b.src) ? `<figure><img src="${esc(b.src)}" alt="${esc(b.alt)}"${b.width ? ` width="${b.width}" height="${b.height}"` : ''}>${b.caption ? `<figcaption>${inline(b.caption)}</figcaption>` : ''}</figure>` : '';
      case 'video': case 'audio': return b.src && safeUrl(b.src) ? `<figure><${b.type} src="${esc(b.src)}" controls preload="metadata"></${b.type}>${b.caption ? `<figcaption>${inline(b.caption)}</figcaption>` : ''}</figure>` : '';
      case 'file': return b.href && safeUrl(b.href) ? `<p><a href="${esc(b.href)}">${esc(b.label || b.href)}</a></p>` : '';
    }
  }).filter(Boolean).join('\n');
}

export function blocksToMarkdown(blocks: Block[]): string {
  return blocks.map((b) => {
    switch (b.type) {
      case 'h2': return `## ${b.text.trim()}`;
      case 'h3': return `### ${b.text.trim()}`;
      case 'ul': return b.items.filter((i) => i.trim()).map((i) => `- ${i.trim()}`).join('\n');
      case 'p': case 'quote': return b.text.trim();
      case 'image': return b.src && safeUrl(b.src) ? `![${b.alt.replace(/[\][]/g, '')}](${b.src}${b.caption.trim() ? ` "${b.caption.trim().replace(/"/g, '”')}"` : ''})` : '';
      default: return '';
    }
  }).filter((x) => x && x !== '## ' && x !== '### ').join('\n\n');
}

export function markdownToBlocks(md: string): Block[] {
  const out: Block[] = [];
  for (const chunk of md.replace(/\r\n/g, '\n').split(/\n{2,}/)) {
    const t = chunk.trim();
    if (!t) continue;
    const im = IMAGE_LINE.exec(t);
    if (im) out.push({ id: newId(), type: 'image', src: im[2], alt: im[1], caption: im[3] ?? '', width: 0, height: 0 });
    else if (t.startsWith('### ')) out.push({ id: newId(), type: 'h3', text: t.slice(4) });
    else if (t.startsWith('## ')) out.push({ id: newId(), type: 'h2', text: t.slice(3) });
    else if (t.split('\n').every((l) => /^[-*]\s+/.test(l))) out.push({ id: newId(), type: 'ul', items: t.split('\n').map((l) => l.replace(/^[-*]\s+/, '')) });
    else out.push({ id: newId(), type: 'p', text: t.replace(/\n/g, ' ') });
  }
  return out;
}

export function moveBlock<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length || from === to) return list;
  const next = [...list];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x);
  return next;
}

/** url-safe id from a title or file name (falls back to a timestamp for non-Latin titles) */
export function slugify(s: string): string {
  const v = s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
  return v || Date.now().toString(36);
}
