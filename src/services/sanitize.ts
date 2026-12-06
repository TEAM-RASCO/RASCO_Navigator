// Allow-list HTML sanitizer for news rich text (Japanese master). Runs in the browser with DOMParser; anything not on
// the list is unwrapped (text kept) or removed (script-like elements). Links: https or same-site only, opened safely.

const KEEP = new Set(['p', 'br', 'strong', 'em', 'b', 'i', 'u', 's', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'a', 'img', 'figure', 'figcaption', 'video', 'audio', 'source', 'code', 'pre', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td']);
const DROP = new Set(['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'textarea', 'select', 'link', 'meta', 'base', 'svg', 'math', 'template', 'noscript']);
const ATTRS: Record<string, string[]> = {
  a: ['href', 'title'],
  img: ['src', 'alt', 'width', 'height'],
  video: ['src', 'controls', 'width', 'height', 'poster', 'preload'],
  audio: ['src', 'controls', 'preload'],
  source: ['src', 'type'],
  th: ['scope'],
};
const URL_ATTRS = new Set(['href', 'src', 'poster']);
const safeUrl = (u: string) => /^https:\/\/[^\s]+$/i.test(u) || /^\/(?!\/)[^\s]*$/.test(u);

export function sanitizeHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const walk = (node: Element) => {
    for (const child of [...node.children]) {
      const tag = child.tagName.toLowerCase();
      if (DROP.has(tag)) { child.remove(); continue; }
      walk(child);
      if (!KEEP.has(tag)) { child.replaceWith(...child.childNodes); continue; }
      const allowed = ATTRS[tag] ?? [];
      for (const a of [...child.attributes]) {
        const name = a.name.toLowerCase();
        if (!allowed.includes(name) || (URL_ATTRS.has(name) && !safeUrl(a.value.trim()))) child.removeAttribute(a.name);
      }
      if (tag === 'a') {
        if (!child.getAttribute('href')) { child.replaceWith(...child.childNodes); continue; }
        if (/^https:/i.test(child.getAttribute('href')!)) { child.setAttribute('rel', 'noopener noreferrer'); child.setAttribute('target', '_blank'); }
      }
      if (tag === 'img') child.setAttribute('loading', 'lazy');
      if (tag === 'video' || tag === 'audio') { child.setAttribute('controls', ''); child.removeAttribute('autoplay'); }
    }
  };
  walk(doc.body);
  return doc.body.innerHTML;
}
