import { useMemo, type ReactNode } from 'react';
import { asset } from '../config/build';
import { usePrefs } from '../app/prefs';
import { Link } from '../app/router';
import { featuredGames, nearReleaseGames, newsSorted } from '../content';
import { formatDate } from '../i18n';
import { GameCard } from '../ui/GameCard';
import { LText, Notice, useTitle } from '../ui/common';
import { greetingKey } from '../ui/Startup';
import { NAV } from '../ui/Sidebar';
import { Icon } from '../ui/Icons';
import { usePanelLayout } from '../ui/layout';
import { sfx } from '../app/sound';

/** A home panel with layout tools (move / collapse / widen / close). Keyboard and touch operable buttons. */
function HomePanel({ id, title, children, layout, index, count }: { id: string; title: string; children: ReactNode; layout: ReturnType<typeof usePanelLayout>; index: number; count: number }) {
  const { t } = usePrefs();
  const collapsed = layout.state.collapsed.includes(id);
  return (
    <section className={`panel ${id.startsWith("feat-") ? "panel-featured" : `panel-${id}`}`} aria-labelledby={`hp-${id}`} data-collapsed={collapsed ? '1' : '0'} data-size={layout.state.wide.includes(id) ? 'wide' : 'normal'}>
      <div className="panel-title">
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
    </section>
  );
}

export function HomePage() {
  const { t, prefs } = usePrefs();
  useTitle(null);
  const soon = nearReleaseGames();
  const featured = featuredGames();
  const latest = newsSorted().slice(0, 5);

  const panels: { id: string; title: string; body: ReactNode }[] = [
    { id: 'soon', title: t('home.upcoming'), body: <div className="grid-2">{soon.map((g) => <GameCard key={g.id} game={g} />)}</div> },
    ...featured.map((g) => ({ id: `feat-${g.id}`, title: t('home.featured'), body: <GameCard game={g} size="large" /> })),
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
