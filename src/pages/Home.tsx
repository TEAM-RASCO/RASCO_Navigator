import { useMemo, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { asset } from '../config/build';
import { IncidentNotice } from './Info';
import { usePrefs } from '../app/prefs';
import { Link } from '../app/router';
import { featuredGames, gamesSorted, nearReleaseGames, newsSorted } from '../content';
import { formatDate } from '../i18n';
import { GameCard, MediaImg, heroOf } from '../ui/GameCard';
import type { Game } from '../content/schema';
import { LText, Notice, StatusBadge, useTitle } from '../ui/common';
import { greetingKey } from '../ui/Startup';
import { NAV } from '../ui/Sidebar';
import { Icon } from '../ui/Icons';
import { ROW, snapHeight, usePanelLayout } from '../ui/layout';
const DRAG = 'application/x-rasco-panel';
import { sfx } from '../app/sound';

/** A home panel with layout tools (move / collapse / widen / close). Keyboard and touch operable buttons. */
function HomePanel({ id, title, children, layout, index, count }: { id: string; title: string; children: ReactNode; layout: ReturnType<typeof usePanelLayout>; index: number; count: number }) {
  const { t } = usePrefs();
  const collapsed = layout.state.collapsed.includes(id);
  const [over, setOver] = useState(false);
  const rows = layout.state.heights[id] ?? null;
  // free resize with grid snap (Q24/Q46): drag the corner; height snaps to 40 px rows, dragging right past half a
  // column makes the panel full width. Double-click resets the size.
  const startResize = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const sec = (e.currentTarget.closest('section') as HTMLElement); const grid = sec.parentElement as HTMLElement;
    const r0 = sec.getBoundingClientRect(); const x0 = e.clientX, y0 = e.clientY; const w0 = layout.state.wide.includes(id);
    e.currentTarget.setPointerCapture(e.pointerId);
    const onMove = (m: PointerEvent) => {
      const h = snapHeight(r0.height + m.clientY - y0);
      const wide = r0.width + m.clientX - x0 > (w0 ? grid.clientWidth * 0.75 : r0.width * 1.5);
      layout.resize(id, h, wide);
    };
    const onUp = () => { window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); };
    window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp);
  };
  return (
    <section className={`panel ${id.startsWith("feat-") ? "panel-featured" : `panel-${id}`}${over ? ' drop-target' : ''}`} aria-labelledby={`hp-${id}`} data-collapsed={collapsed ? '1' : '0'} data-size={layout.state.wide.includes(id) ? 'wide' : 'normal'}
      style={rows && !collapsed ? { height: rows * ROW, overflow: 'auto' } : undefined}
      onDragOver={(e) => { if (e.dataTransfer.types.includes(DRAG)) { e.preventDefault(); setOver(true); } }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const from = e.dataTransfer.getData(DRAG); if (from) layout.dropOn(from, id); }}>
      <div className="panel-title" draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG, id); e.dataTransfer.effectAllowed = 'move'; }} title={t('panel.drag')}>
        <h2 id={`hp-${id}`}>{title}</h2>
        <span className="panel-tools">
          <button type="button" className="panel-tool" onClick={() => layout.moveBy(id, -1)} disabled={index === 0} aria-label={`${t('panel.moveUp')}: ${title}`} title={t('panel.moveUp')}>◀</button>
          <button type="button" className="panel-tool" onClick={() => layout.moveBy(id, 1)} disabled={index === count - 1} aria-label={`${t('panel.moveDown')}: ${title}`} title={t('panel.moveDown')}>▶</button>
          <button type="button" className="panel-tool" onClick={() => layout.widen(id)} aria-label={`${t('panel.wide')}: ${title}`} title={t('panel.wide')}>⇔</button>
          <button type="button" className="panel-tool" onClick={() => { void sfx(collapsed ? 'S05' : 'S06'); layout.collapse(id); }} aria-expanded={!collapsed} aria-label={`${collapsed ? t('panel.expand') : t('panel.collapse')}: ${title}`} title={collapsed ? t('panel.expand') : t('panel.collapse')}>{collapsed ? '▾' : '▴'}</button>
          <button type="button" className="panel-tool" onClick={() => { void sfx('S16'); layout.hide(id); }} aria-label={`${t('panel.close')}: ${title}`} title={t('panel.close')}>✕</button>
        </span>
      </div>
      <div className="panel-body">{children}</div>
      {!collapsed && <button type="button" className="panel-resize" aria-label={`${t('panel.resize')}: ${title}`} title={t('panel.resize')} onPointerDown={startResize} onDoubleClick={() => layout.resize(id, null, false)}
        onKeyDown={(e) => { const cur = rows ?? snapHeight((e.currentTarget.closest('section') as HTMLElement).getBoundingClientRect().height); if (e.key === 'ArrowDown') { e.preventDefault(); layout.resize(id, snapHeight((cur + 1) * ROW), layout.state.wide.includes(id)); } if (e.key === 'ArrowUp') { e.preventDefault(); layout.resize(id, snapHeight((cur - 1) * ROW), layout.state.wide.includes(id)); } if (e.key === 'Escape') layout.resize(id, null, false); }}>◢</button>}
    </section>
  );
}

/** The top spotlight: the first featured game, full width, as large as the screen allows. */
function Spotlight({ game }: { game: Game }) {
  const { t } = usePrefs();
  const hero = heroOf(game);
  return (
    <section className="home-spotlight" aria-labelledby="spot-title" data-game={game.id}>
      {hero && <MediaImg m={hero} sizes="100vw" className="home-spotlight-art" eager />}
      <div className="home-spotlight-text">
        <p className="home-spotlight-kicker">{t(game.status === 'released' ? 'home.spotlightOut' : 'home.featured')}</p>
        <h2 id="spot-title" className="sr-only">{game.name}</h2>
        <StatusBadge game={game} />
        {game.release?.tagline && <LText as="p" value={game.release.tagline} className="home-spotlight-tagline" />}
        <p className="home-spotlight-actions">
          {game.playUrl && <a className="btn btn-primary btn-big" href={game.playUrl} target="_blank" rel="noopener noreferrer" onClick={() => void sfx('S10')}><span lang="en">PLAY NOW</span> <Icon name="external" size={18} /></a>}
          <Link className="btn btn-big" to={`/games/${game.id}`}>{t('home.spotlightMore')}</Link>
        </p>
      </div>
    </section>
  );
}

export function HomePage() {
  const { t, prefs } = usePrefs();
  useTitle(null);
  const soon = nearReleaseGames();
  const featured = featuredGames();
  const latest = newsSorted().slice(0, 5);

  const spot = featured[0];
  const released = gamesSorted().filter((g) => g.status === 'released' && g.id !== spot?.id);

  const panels: { id: string; title: string; body: ReactNode }[] = [
    ...(released.length ? [{ id: 'released', title: t('home.newReleases'), body: released.length === 1 ? <GameCard game={released[0]} size="large" /> : <div className="grid-2">{released.map((g) => <GameCard key={g.id} game={g} />)}</div> }] : []),
    ...(soon.length ? [{ id: 'soon', title: t('home.upcoming'), body: <div className="grid-2">{soon.map((g) => <GameCard key={g.id} game={g} />)}</div> }] : []),
    { id: 'games', title: t('home.allGames'), body: <div className="grid-2">{gamesSorted().filter((g) => g.id !== spot?.id).map((g) => <GameCard key={g.id} game={g} />)}</div> },
    ...featured.slice(1).map((g) => ({ id: `feat-${g.id}`, title: t('home.featured'), body: <GameCard game={g} size="large" /> })),
    {
      id: 'news', title: t('home.latestNews'), body: latest.length === 0 ? <Notice tone="empty">{t('news.empty')}</Notice> : (
        <ul className="news-list compact">
          {latest.map((a) => <li key={a.id}><Link to={`/news/${a.id}`}><time dateTime={a.date}>{formatDate(prefs.locale, a.date)}</time> <LText value={a.title} /></Link></li>)}
        </ul>
      ),
    },
    {
      id: 'quick', title: t('home.quick'), body: (
        <ul className="quick-links">
          {NAV.filter((n) => n.id !== 'home').map((n) => <li key={n.id}><Link to={n.to}><Icon name={n.icon} size={22} /> {t(n.label)}</Link></li>)}
        </ul>
      ),
    },
  ];
  const ids = useMemo(() => panels.map((p) => p.id), [panels.map((p) => p.id).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const layout = usePanelLayout('home', ids);
  const visible = layout.state.order.filter((id) => !layout.state.hidden.includes(id));
  const byId = Object.fromEntries(panels.map((p) => [p.id, p]));

  return (
    <div className="page home">
      <IncidentNotice />
      {spot && <Spotlight game={spot} />}
      <section className="home-hero" aria-labelledby="home-title">
        <div className="home-hero-art">
          {/* the whole transparent logo, never cropped; no product wordmark next to it (there is no official one) */}
          <img src={asset('/icons/rasco-logo-light.png')} alt="TEAM RASCO" width={1148} height={477} decoding="async" />
        </div>
        <div className="home-hero-text">
          <h1 id="home-title" className="sr-only">RASCO Navigator — TEAM RASCO</h1>
          <p className="home-greet">{t(greetingKey(new Date().getHours()))}</p>
          <p className="home-slogan" lang="en">MAKE WORLDS. MOVE PEOPLE.</p>
          <p className="home-tagline">{t('site.tagline')}</p>
        </div>
      </section>

      <div className="home-panels">
        {visible.map((id, i) => <HomePanel key={id} id={id} title={byId[id].title} layout={layout} index={i} count={visible.length}>{byId[id].body}</HomePanel>)}
      </div>

      <div className="hidden-panels small">
        {layout.state.hidden.length > 0 && <>
          <span className="muted">{t('panel.hidden')}</span>
          {layout.state.hidden.map((id) => <button key={id} type="button" className="btn-mini" onClick={() => layout.hide(id)}>{t('panel.restore')}: {byId[id]?.title ?? id}</button>)}
        </>}
        <button type="button" className="btn-mini" onClick={layout.reset}>{t('layout.reset')}</button>
        <span className="muted">{t('layout.note')}</span>
      </div>
    </div>
  );
}
