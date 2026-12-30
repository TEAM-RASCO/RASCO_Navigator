import { BASE, SINGLE } from '../config/build';
import { EMBEDDED, type HostMessage } from './embed';
import { createContext, useCallback, useContext, useEffect, useState, type AnchorHTMLAttributes, type MouseEvent, type ReactNode } from 'react';

// Small History-API router: real URLs (deep links, refresh, back/forward). Static hosts serve dist/404.html (a copy
// of index.html) for unknown paths so deep links still boot the app.

export type Route =
  | { name: 'home' }
  | { name: 'games' }
  | { name: 'game'; id: string }
  | { name: 'news' }
  | { name: 'article'; id: string }
  | { name: 'wiki' }
  | { name: 'wikiArticle'; id: string }
  | { name: 'downloads' }
  | { name: 'community' }
  | { name: 'about' }
  | { name: 'settings' }
  | { name: 'search' }
  | { name: 'authors' }
  | { name: 'author'; id: string }
  | { name: 'calendar' }
  | { name: 'network' }
  | { name: 'archive' }
  | { name: 'updates' }
  | { name: 'clock' }
  | { name: 'translations' }
  | { name: 'diagnostics' }
  | { name: 'blogs' }
  | { name: 'blog'; id: string }
  | { name: 'blogPost'; id: string; slug: string }
  | { name: 'blogArchive'; id: string }
  | { name: 'admin' }
  | { name: 'adminGithub' }
  | { name: 'notFound'; path: string };

export function matchRoute(pathname: string): Route {
  const p = pathname.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  const seg = p.split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  if (seg.length === 0) return { name: 'home' };
  const [a, b, ...rest] = seg;
  // /blog/<blog>/<post-slug> and /blog/<blog>/archive are the only three-segment paths
  if (a === 'blog') {
    const ok = (x?: string) => !!x && /^[a-z0-9][a-z0-9-]*$/.test(x);
    if (!b) return { name: 'blogs' };
    if (!ok(b) || rest.length > 1) return { name: 'notFound', path: p };
    if (!rest.length) return { name: 'blog', id: b };
    if (rest[0] === 'archive') return { name: 'blogArchive', id: b };
    return ok(rest[0]) ? { name: 'blogPost', id: b, slug: rest[0] } : { name: 'notFound', path: p };
  }
  if (rest.length) return { name: 'notFound', path: p };
  const id = b && /^[a-z0-9][a-z0-9-]*$/.test(b) ? b : null;
  switch (a) {
    case 'games': return b ? (id ? { name: 'game', id } : { name: 'notFound', path: p }) : { name: 'games' };
    case 'news': return b ? (id ? { name: 'article', id } : { name: 'notFound', path: p }) : { name: 'news' };
    case 'wiki': return b ? (id ? { name: 'wikiArticle', id } : { name: 'notFound', path: p }) : { name: 'wiki' };
    case 'admin':
      // /admin = staff console (or the GitHub editor when no account backend is configured); /admin/github = GitHub editor
      return !b ? { name: 'admin' } : b === 'github' ? { name: 'adminGithub' } : { name: 'notFound', path: p };
    case 'authors': return b ? (id ? { name: 'author', id } : { name: 'notFound', path: p }) : { name: 'authors' };
    case 'search': case 'calendar': case 'network': case 'archive': case 'updates': case 'clock': case 'translations': case 'diagnostics':
    case 'downloads': case 'community': case 'about': case 'settings':
      return b ? { name: 'notFound', path: p } : { name: a };
    default: return { name: 'notFound', path: p };
  }
}

/** top-level section of a route (for sidebar highlighting) */
export function sectionOf(r: Route): string {
  switch (r.name) {
    case 'game': return 'games';
    case 'article': return 'news';
    case 'wikiArticle': return 'wiki';
    case 'author': return 'authors';
    case 'blog': case 'blogPost': case 'blogArchive': return 'blogs';
    case 'notFound': return '';
    default: return r.name;
  }
}

interface RouterCtx { path: string; route: Route; navigate: (to: string, opts?: { replace?: boolean }) => void; /** in-site window only: is there a page before / after this one */ hist: { back: boolean; forward: boolean } }
const Ctx = createContext<RouterCtx | null>(null);

/** current path: real URL path, or the URL hash ("#/games") in the single-file build */
const stripBase = (p: string) => (BASE !== '/' && (p + '/').startsWith(BASE) ? '/' + p.slice(BASE.length) : p);
const currentPath = () => (SINGLE ? (window.location.hash.replace(/^#/, '') || '/') : stripBase(window.location.pathname) + window.location.search);
/** query parameters of the current in-site path (works for both real URLs and the single-file hash routing) */
export const queryOf = (path: string) => new URLSearchParams(path.includes('?') ? path.slice(path.indexOf('?') + 1) : '');
export const hrefFor = (to: string) => (SINGLE ? `#${to}` : BASE.replace(/\/$/, '') + to);

export function RouterProvider({ children, onNavigate }: { children: ReactNode; onNavigate?: () => void }) {
  const [path, setPath] = useState(currentPath);
  useEffect(() => {
    const on = () => { setPath(currentPath()); onNavigate?.(); };
    window.addEventListener('popstate', on);
    if (SINGLE) window.addEventListener('hashchange', on);
    return () => { window.removeEventListener('popstate', on); window.removeEventListener('hashchange', on); };
  }, [onNavigate]);
  // A page in an in-site window keeps its own list of visited pages: entries of a frame would otherwise get mixed into the
  // back button of the whole browser tab.
  const [own, setOwn] = useState(() => ({ list: [currentPath()], at: 0 }));
  useEffect(() => {
    if (!EMBEDDED) return;
    const on = (e: MessageEvent) => {
      const m = e.data as HostMessage;
      if (e.origin !== window.location.origin || e.source !== window.parent || m?.type !== 'rasco-go') return;
      setOwn((o) => {
        const at = o.at + (m.dir === 'back' ? -1 : 1);
        if (at < 0 || at >= o.list.length) return o;
        window.history.replaceState(null, '', hrefFor(o.list[at])); setPath(o.list[at]);
        return { ...o, at };
      });
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []);
  const navigate = useCallback((to: string, opts?: { replace?: boolean }) => {
    if (to === currentPath()) return;
    const url = hrefFor(to);
    if (EMBEDDED) {
      window.history.replaceState(null, '', url); setPath(currentPath()); onNavigate?.();
      setOwn((o) => { const list = [...o.list.slice(0, o.at + (opts?.replace ? 0 : 1)), to]; return { list, at: list.length - 1 }; });
      return;
    }
    if (opts?.replace) window.history.replaceState(null, '', url); else window.history.pushState(null, '', url);
    setPath(currentPath());
    onNavigate?.();
  }, [onNavigate]);
  return <Ctx.Provider value={{ path, route: matchRoute(path), navigate, hist: { back: own.at > 0, forward: own.at < own.list.length - 1 } }}>{children}</Ctx.Provider>;
}

export function useRouter(): RouterCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useRouter outside RouterProvider');
  return c;
}

/** Internal link: real <a href> (open in new tab / copy link still work), client-side navigation on plain click. */
export function Link({ to, onClick, ...rest }: { to: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const { navigate, path } = useRouter();
  const click = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(to);
  };
  return <a href={hrefFor(to)} data-path={to} onClick={click} aria-current={path === to ? 'page' : undefined} {...rest} />;
}
