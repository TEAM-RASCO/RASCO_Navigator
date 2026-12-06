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
  | { name: 'notFound'; path: string };

export function matchRoute(pathname: string): Route {
  const p = pathname.replace(/\/+$/, '') || '/';
  const seg = p.split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  if (seg.length === 0) return { name: 'home' };
  const [a, b, ...rest] = seg;
  if (rest.length) return { name: 'notFound', path: p };
  const id = b && /^[a-z0-9][a-z0-9-]*$/.test(b) ? b : null;
  switch (a) {
    case 'games': return b ? (id ? { name: 'game', id } : { name: 'notFound', path: p }) : { name: 'games' };
    case 'news': return b ? (id ? { name: 'article', id } : { name: 'notFound', path: p }) : { name: 'news' };
    case 'wiki': return b ? (id ? { name: 'wikiArticle', id } : { name: 'notFound', path: p }) : { name: 'wiki' };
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
    case 'notFound': return '';
    default: return r.name;
  }
}

interface RouterCtx { path: string; route: Route; navigate: (to: string, opts?: { replace?: boolean }) => void }
const Ctx = createContext<RouterCtx | null>(null);

export function RouterProvider({ children, onNavigate }: { children: ReactNode; onNavigate?: () => void }) {
  const [path, setPath] = useState(() => window.location.pathname);
  useEffect(() => {
    const on = () => { setPath(window.location.pathname); onNavigate?.(); };
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, [onNavigate]);
  const navigate = useCallback((to: string, opts?: { replace?: boolean }) => {
    if (to === window.location.pathname) return;
    if (opts?.replace) window.history.replaceState(null, '', to); else window.history.pushState(null, '', to);
    setPath(window.location.pathname);
    onNavigate?.();
  }, [onNavigate]);
  return <Ctx.Provider value={{ path, route: matchRoute(path), navigate }}>{children}</Ctx.Provider>;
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
  return <a href={to} onClick={click} aria-current={path === to ? 'page' : undefined} {...rest} />;
}
