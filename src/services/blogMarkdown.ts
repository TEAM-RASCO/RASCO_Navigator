// Safe Markdown for blog posts. Produces a small tree that React renders as elements: raw HTML is never passed
// through, links and images must be https (or a site path), so a post cannot inject markup or scripts.
// Supported: # / ## / ### headings, paragraphs (single line breaks kept — diary style), > quotes, - / * lists,
// 1. lists, ``` code blocks, --- rules, ![alt](https://…) images on their own line, and inline **bold**, *italic*,
// ~~strike~~, `code`, [text](url) and bare https:// links.

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'br' }
  | { t: 'b' | 'i' | 's'; c: Inline[] }
  | { t: 'code'; v: string }
  | { t: 'a'; href: string; c: Inline[] };

export type BlogBlock =
  | { t: 'h1' | 'h2' | 'h3'; c: Inline[] }
  | { t: 'p'; c: Inline[] }
  | { t: 'quote'; c: BlogBlock[] }
  | { t: 'ul' | 'ol'; items: Inline[][] }
  | { t: 'pre'; v: string }
  | { t: 'hr' }
  | { t: 'img'; src: string; alt: string };

export const safeHref = (u: string): string | null => {
  const v = u.trim();
  if (/^https:\/\/[^\s"<>]+$/i.test(v)) return v;
  if (/^\/(?!\/)[^\s"<>]*$/.test(v)) return v; // in-site path
  return null;
};

export function parseInline(s: string): Inline[] {
  const out: Inline[] = [];
  let buf = '';
  const push = () => { if (buf) { out.push({ t: 'text', v: buf }); buf = ''; } };
  let i = 0;
  while (i < s.length) {
    const rest = s.slice(i);
    let m: RegExpExecArray | null;
    if (rest[0] === '\\' && rest.length > 1 && /[\\`*_~[\]()#>!-]/.test(rest[1])) { buf += rest[1]; i += 2; continue; }
    if ((m = /^`([^`]+)`/.exec(rest))) { push(); out.push({ t: 'code', v: m[1] }); i += m[0].length; continue; }
    if ((m = /^\*\*([^*]+?)\*\*/.exec(rest))) { push(); out.push({ t: 'b', c: parseInline(m[1]) }); i += m[0].length; continue; }
    if ((m = /^~~([^~]+?)~~/.exec(rest))) { push(); out.push({ t: 's', c: parseInline(m[1]) }); i += m[0].length; continue; }
    if ((m = /^\*([^*\s][^*]*?)\*/.exec(rest))) { push(); out.push({ t: 'i', c: parseInline(m[1]) }); i += m[0].length; continue; }
    if ((m = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(rest))) {
      const href = safeHref(m[2]);
      push();
      if (href) out.push({ t: 'a', href, c: parseInline(m[1]) }); else out.push({ t: 'text', v: m[1] });
      i += m[0].length; continue;
    }
    if ((m = /^https:\/\/[^\s<>"）」』、。]+/.exec(rest)) && (i === 0 || /[\s(（「]/.test(s[i - 1]))) {
      const url = m[0].replace(/[.,!?)]+$/, '');
      push(); out.push({ t: 'a', href: url, c: [{ t: 'text', v: url }] }); i += url.length; continue;
    }
    buf += rest[0]; i += 1;
  }
  push();
  return out;
}

const withBreaks = (lines: string[]): Inline[] => lines.flatMap((l, k) => (k ? [{ t: 'br' } as Inline, ...parseInline(l)] : parseInline(l)));

export function parseBlog(md: string): BlogBlock[] {
  const lines = md.replace(/\r\n?/g, '\n').split('\n');
  const out: BlogBlock[] = [];
  let i = 0;
  while (i < lines.length) {
    const raw = lines[i];
    const line = raw.trim();
    if (!line) { i++; continue; }
    if (line.startsWith('```')) {
      const body: string[] = []; i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) body.push(lines[i++]);
      i++; out.push({ t: 'pre', v: body.join('\n') }); continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) { out.push({ t: 'hr' }); i++; continue; }
    let m = /^(#{1,3})\s+(.*)$/.exec(line);
    if (m) { out.push({ t: (['h1', 'h2', 'h3'] as const)[m[1].length - 1], c: parseInline(m[2]) }); i++; continue; }
    m = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(line);
    if (m) { const src = safeHref(m[2]); if (src) out.push({ t: 'img', src, alt: m[1] }); else out.push({ t: 'p', c: parseInline(m[1]) }); i++; continue; }
    if (line.startsWith('>')) {
      const q: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) q.push(lines[i++].trim().replace(/^>\s?/, ''));
      out.push({ t: 'quote', c: parseBlog(q.join('\n')) }); continue;
    }
    if (/^[-*]\s+/.test(line) || /^\d+[.)]\s+/.test(line)) {
      const ordered = /^\d+[.)]\s+/.test(line);
      const re = ordered ? /^\d+[.)]\s+(.*)$/ : /^[-*]\s+(.*)$/;
      const items: Inline[][] = [];
      while (i < lines.length && re.test(lines[i].trim())) items.push(parseInline(re.exec(lines[i++].trim())![1]));
      out.push({ t: ordered ? 'ol' : 'ul', items }); continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(```|>|#{1,3}\s|[-*]\s|\d+[.)]\s|-{3,}$|\*{3,}$|!\[)/.test(lines[i].trim())) para.push(lines[i++].trim());
    if (!para.length) { para.push(line); i++; }
    out.push({ t: 'p', c: withBreaks(para) });
  }
  return out;
}

/** plain text (for excerpts, search and reading time) */
export function blogPlainText(md: string): string {
  const flat = (c: Inline[]): string => c.map((x) => (x.t === 'text' || x.t === 'code' ? x.v : x.t === 'br' ? ' ' : 'c' in x ? flat(x.c) : '')).join('');
  const blk = (b: BlogBlock): string => (b.t === 'p' || b.t === 'h1' || b.t === 'h2' || b.t === 'h3' ? flat(b.c) : b.t === 'quote' ? b.c.map(blk).join(' ') : b.t === 'ul' || b.t === 'ol' ? b.items.map(flat).join(' ') : b.t === 'pre' ? b.v : '');
  return parseBlog(md).map(blk).join(' ').replace(/\s+/g, ' ').trim();
}
