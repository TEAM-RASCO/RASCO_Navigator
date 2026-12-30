import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { PrefsProvider, usePrefs, shouldShowStartup, markStartupShown, sessionStore, localStore } from './prefs';
import { RouterProvider, useRouter, sectionOf, type Route } from './router';
import { playSound, sfx, unlockAudio } from './sound';
import { Toolbar } from '../ui/Toolbar';
import { Sidebar } from '../ui/Sidebar';
import { StatusBar } from '../ui/StatusBar';
import { Startup } from '../ui/Startup';
import { CustomCursor } from '../ui/Cursor';
import { asset } from '../config/build';
import { EMBEDDED } from './embed';
import { ErrorScreen } from '../ui/ErrorScreen';
import { FrameReporter, WindowsProvider } from '../ui/Windows';
import { HomePage } from '../pages/Home';
import { GamesPage, GameDetailPage } from '../pages/Games';
import { NewsPage, ArticlePage } from '../pages/News';
import { WikiPage, WikiArticlePage } from '../pages/Wiki';
import { DownloadsPage } from '../pages/Downloads';
import { CommunityPage } from '../pages/Community';
import { AboutPage } from '../pages/About';
import { SettingsPage } from '../pages/Settings';
import { NotFoundPage } from '../pages/NotFound';
import { SearchPage, useSearchShortcut } from '../pages/Search';
import { ArchivePage, AuthorPage, AuthorsPage, CalendarPage, NetworkPage, UpdatesPage } from '../pages/Info';
import { ClockPage, DiagnosticsPage, TranslationsPage } from '../pages/Tools';
import { BlogArchivePage, BlogHomePage, BlogPostPage, BlogsPage } from '../pages/Blog';
import { FirstRun, FIRST_RUN_KEY, MobileNav, OfflineBanner, PerfAutoCheck, useSwipeDrawer } from '../ui/Mobile';
import { MiniPlayerHost } from '../ui/MediaPlayer';
import { useTitle } from '../ui/common';
import { supabaseConfigured } from '../services/supabase';

// Admin mode is not part of the public navigation and is loaded only when /admin is opened.
const AdminPage = lazy(() => import('../admin/AdminPage').then((m) => ({ default: m.AdminPage })));
const StaffConsole = lazy(() => import('../staff/StaffConsole').then((m) => ({ default: m.StaffConsole })));

function Page({ route }: { route: Route }) {
  switch (route.name) {
    case 'home': return <HomePage />;
    case 'games': return <GamesPage />;
    case 'game': return <GameDetailPage id={route.id} />;
    case 'news': return <NewsPage />;
    case 'article': return <ArticlePage id={route.id} />;
    case 'wiki': return <WikiPage />;
    case 'wikiArticle': return <WikiArticlePage id={route.id} />;
    case 'downloads': return <DownloadsPage />;
    case 'community': return <CommunityPage />;
    case 'about': return <AboutPage />;
    case 'settings': return <SettingsPage />;
    case 'search': return <SearchPage />;
    case 'authors': return <AuthorsPage />;
    case 'author': return <AuthorPage id={route.id} />;
    case 'calendar': return <CalendarPage />;
    case 'network': return <NetworkPage />;
    case 'archive': return <ArchivePage />;
    case 'updates': return <UpdatesPage />;
    case 'clock': return <ClockPage />;
    case 'translations': return <TranslationsPage />;
    case 'diagnostics': return <DiagnosticsPage />;
    case 'blogs': return <BlogsPage />;
    case 'blog': return <BlogHomePage id={route.id} />;
    case 'blogPost': return <BlogPostPage id={route.id} slug={route.slug} />;
    case 'blogArchive': return <BlogArchivePage id={route.id} />;
    case 'admin': return <Suspense fallback={<p className="loading">…</p>}>{supabaseConfigured ? <StaffConsole /> : <AdminPage />}</Suspense>;
    case 'adminGithub': return <Suspense fallback={<p className="loading">…</p>}><AdminPage /></Suspense>;
    case 'notFound': return <NotFoundPage />;
  }
}

/** a page inside an in-site window: the page alone, without toolbar, sidebar, start screen or status bar */
function EmbeddedShell() {
  const { route, path, hist } = useRouter();
  const mainRef = useRef<HTMLElement>(null);
  const first = useRef(true);
  useEffect(() => { document.documentElement.dataset.route = route.name; document.documentElement.dataset.embedded = '1'; }, [route.name]);
  // not on the first page: a window that is opened or restored must not take the focus out of the main screen
  useEffect(() => { if (first.current) { first.current = false; return; } mainRef.current?.focus({ preventScroll: true }); window.scrollTo({ top: 0 }); }, [path]);
  return (
    <div className="app app-embedded">
      <main id="main" ref={mainRef} tabIndex={-1} className="main"><ErrorScreen key={path} path={path}><Page route={route} /></ErrorScreen></main>
      <FrameReporter path={path} back={hist.back} forward={hist.forward} />
    </div>
  );
}

function Shell() {
  const { prefs, set, t } = usePrefs();
  const { route, path, navigate } = useRouter();
  useSearchShortcut(navigate);
  // Q99: game pages hide the top toolbar (the page keeps back / home links)
  useEffect(() => { document.documentElement.dataset.route = route.name; }, [route.name]);
  const [drawer, setDrawer] = useState(false); // mobile drawer (independent of the persisted desktop sidebar state)
  const [startup, setStartup] = useState(() => shouldShowStartup(prefs.startup, sessionStore(), localStore()));
  const [firstRun, setFirstRun] = useState(() => !localStore()?.getItem(FIRST_RUN_KEY));
  useSwipeDrawer(drawer, setDrawer);
  const mainRef = useRef<HTMLElement>(null);
  const first = useRef(true);
  useTitle(null);

  // move focus to the main region after client-side navigation (screen readers announce the new page)
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    setDrawer(false);
    mainRef.current?.focus({ preventScroll: true });
    mainRef.current?.scrollTo?.({ top: 0 });
    window.scrollTo({ top: 0 });
    playSound('navigate', prefs.sound, prefs.volume);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  const closeStartup = useCallback(() => { markStartupShown(sessionStore(), localStore()); setStartup(false); }, []);
  useEffect(() => {
    const on = () => setStartup(true);
    window.addEventListener('rasco:replay-startup', on);
    return () => window.removeEventListener('rasco:replay-startup', on);
  }, []);

  // full-screen rebuild effect on theme change (Q23/Q61); content, forms and state are untouched
  const [shift, setShift] = useState(0);
  const lastTheme = useRef(prefs.theme);
  useEffect(() => {
    if (lastTheme.current === prefs.theme) return;
    lastTheme.current = prefs.theme;
    setShift((n) => n + 1);
    void sfx('S11');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.theme]);

  // in-site exit (Q60): close animation + sound, then a standby screen; only this operation is guaranteed (not tab close)
  const [standby, setStandby] = useState(false);
  const exit = () => { void sfx('S02'); setStandby(true); };

  // site-wide click sounds (Q77/Q78): left = S13, right = S14 (touch counts as left, Q205); hover sound only on
  // elements marked data-hover-sound (Q79). The first gesture also unlocks audio (Q91).
  useEffect(() => {
    const down = (e: PointerEvent) => {
      unlockAudio();
      if (e.button === 0) void sfx('S13', { x: e.clientX });
      else if (e.button === 2) void sfx('S14', { x: e.clientX });
      if (e.pointerType === 'touch' && prefs.haptics && 'vibrate' in navigator) navigator.vibrate?.(8); // Q206
    };
    const key = () => unlockAudio();
    let lastHover: Element | null = null;
    const over = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const el = (e.target as Element | null)?.closest?.('[data-hover-sound]') ?? null;
      if (el && el !== lastHover) void sfx('S03', { x: e.clientX });
      lastHover = el;
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerover', over, true);
    return () => { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true); window.removeEventListener('pointerover', over, true); };
  }, [prefs.haptics]);

  const toggleSidebar = () => {
    if (window.matchMedia('(max-width: 899px)').matches) setDrawer((d) => !d);
    else set({ sidebarOpen: !prefs.sidebarOpen });
    playSound('toggle', prefs.sound, prefs.volume);
  };
  const sidebarVisible = prefs.sidebarOpen;

  return (
    <div className="app" data-sidebar={sidebarVisible ? 'open' : 'closed'} data-drawer={drawer ? 'open' : 'closed'}>
      <div className="bg-anim" aria-hidden="true" />
      <a className="skip-link" href="#main">{t('skip.toMain')}</a>
      <Toolbar onToggleSidebar={toggleSidebar} sidebarOpen={sidebarVisible} drawerOpen={drawer} onExit={exit} />
      <div className="app-body">
        <Sidebar current={sectionOf(route)} drawerOpen={drawer} onClose={() => setDrawer(false)} />
        {drawer && <div className="drawer-scrim" onClick={() => setDrawer(false)} aria-hidden="true" />}
        <main id="main" ref={mainRef} tabIndex={-1} className="main" aria-live="off">
          <ErrorScreen key={path} path={path}><Page route={route} /></ErrorScreen>
        </main>
      </div>
      <OfflineBanner />
      <StatusBar />
      <MobileNav current={sectionOf(route)} onMenu={() => setDrawer((d) => !d)} menuOpen={drawer} />
      {startup && <Startup onDone={closeStartup} />}
      {!startup && firstRun && <FirstRun onDone={() => setFirstRun(false)} />}
      {!startup && <PerfAutoCheck />}
      {shift > 0 && <div key={shift} className="theme-shift" aria-hidden="true" onAnimationEnd={() => setShift(0)} />}
      {standby && (
        <div className="standby" role="dialog" aria-modal="true" aria-labelledby="standby-title">
          <div className="standby-inner">
            <img src={asset('/brand/rasco-primary-square.jpg')} alt="" width={160} height={160} />
            <h2 id="standby-title">{t('standby.title')}</h2>
            <button type="button" className="btn btn-primary" autoFocus onClick={() => { setStandby(false); setStartup(true); }}>{t('standby.resume')}</button>
          </div>
        </div>
      )}
      <MiniPlayerHost />
      <CustomCursor />
    </div>
  );
}

export function App() {
  return (
    <PrefsProvider>
      <RouterProvider>
        {EMBEDDED ? <EmbeddedShell /> : <WindowsProvider><Shell /></WindowsProvider>}
      </RouterProvider>
    </PrefsProvider>
  );
}
