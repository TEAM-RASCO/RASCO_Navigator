import { GameVideos } from '../ui/GameVideos';
import { sfx } from '../app/sound';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { usePrefs } from '../app/prefs';
import { Link } from '../app/router';
import { gameById, gamesSorted } from '../content';
import type { Game } from '../content/schema';
import { PLAYABLE } from '../content/status';
import { formatDate, intlTag, pickText, type MessageKey } from '../i18n';
import { pair, useEntries } from '../services/entries';
import { fileUrl } from '../services/files';
import { GameCard, MediaImg, NoMedia, heroOf } from '../ui/GameCard';
import { LText, Notice, PageHeader, Panel, StatusBadge, StatusLegend, useTitle } from '../ui/common';
import { Icon } from '../ui/Icons';
import { InterestVote } from '../ui/InterestVote';
import { NotFoundPage } from './NotFound';
import { ReleasePage } from './Release';
import { ShowcasePage } from './Showcase';

/** Unannounced works (Q111): only what the staff published as a teaser, without a name. Nothing is shown when there is none. */
function Teasers() {
  const { t, prefs } = usePrefs();
  const list = useEntries('teaser');
  if (!list.length) return null;
  return (
    <section className="teasers" aria-labelledby="teasers-h">
      <h2 id="teasers-h">{t('teaser.title')}</h2>
      <ul>{list.map((e) => { const img = fileUrl(e.data.image); const d = e.data.reveal; return (
        <li key={e.id} className="teaser">
          {img && <img src={img} alt="" loading="lazy" decoding="async" />}
          <div><h3><LText value={pair(e.data, 'title')} /></h3><LText as="p" className="prewrap" value={pair(e.data, 'text')} />
            {d && <p className="teaser-date">{t('teaser.reveal')}: <time dateTime={d}>{d.length === 7 ? new Intl.DateTimeFormat(intlTag(prefs.locale), { year: 'numeric', month: 'long' }).format(new Date(`${d}-01T00:00:00`)) : formatDate(prefs.locale, d)}</time></p>}</div>
        </li>
      ); })}</ul>
    </section>
  );
}

export function GamesPage() {
  const { t } = usePrefs();
  return (
    <div className="page">
      <PageHeader title={t('games.title')} lead={t('games.intro')} />
      <div className="grid-games">
        {gamesSorted().map((g) => <GameCard key={g.id} game={g} headingLevel={2} />)}
      </div>
      <Teasers />
      <StatusLegend highlight={gamesSorted().map((g) => g.status)} />
    </div>
  );
}

export function Gallery({ game }: { game: Game }) {
  const { t, prefs } = usePrefs();
  const [open, setOpen] = useState<number | null>(null);
  const dlg = useRef<HTMLDialogElement>(null);
  const items = game.media.filter((m) => m.kind !== 'thumbnail');
  const close = useCallback(() => { dlg.current?.close(); setOpen(null); }, []);
  useEffect(() => {
    if (open === null) return;
    if (!dlg.current?.open) dlg.current?.showModal?.();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') setOpen((i) => (i === null ? i : (i + 1) % items.length));
      if (e.key === 'ArrowLeft') setOpen((i) => (i === null ? i : (i - 1 + items.length) % items.length));
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [open, items.length]);
  const [show, setShow] = useState(false);
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    if (!show || open === null) return;
    const id = window.setInterval(() => setOpen((i) => (i === null ? i : (i + 1) % items.length)), 4000);
    return () => window.clearInterval(id);
  }, [show, open, items.length]);
  useEffect(() => { if (open === null) { setShow(false); setZoom(false); } }, [open]);
  const cur = open === null ? null : items[open];
  const [load, setLoad] = useState(!prefs.dataSaver); // Q250: gallery images load on request in data saver mode
  if (!load) return <p><button type="button" className="btn" onClick={() => setLoad(true)}>{t('saver.loadGallery').replace('{n}', String(items.length))}</button></p>;
  return (
    <>
      <ul className="gallery">
        {items.map((m, i) => (
          <li key={m.captureId}>
            <figure>
              <button type="button" className="gallery-btn" onClick={() => setOpen(i)} aria-label={`${t('game.viewImage')}: ${pickText(prefs.locale, m.alt).text}`}>
                <MediaImg m={m} sizes="(min-width: 1200px) 30vw, (min-width: 600px) 45vw, 100vw" />
              </button>
              <LText as="figcaption" value={m.caption} />
            </figure>
          </li>
        ))}
      </ul>
      <dialog ref={dlg} className="lightbox" onClose={() => setOpen(null)} onCancel={close} aria-label={t('game.gallery')}>
        {cur && (
          <figure className={zoom ? 'zoomed' : ''} onClick={() => setZoom((z) => !z)}>
            <MediaImg m={cur} sizes="100vw" eager />
            <LText as="figcaption" value={cur.caption} />
          </figure>
        )}
        <div className="lightbox-ctl">
          <button type="button" className="btn" onClick={() => setOpen((i) => (i === null ? i : (i - 1 + items.length) % items.length))}>{t('game.prev')}</button>
          <span aria-live="polite">{open === null ? '' : `${open + 1} / ${items.length}`}</span>
          <button type="button" className="btn" onClick={() => setOpen((i) => (i === null ? i : (i + 1) % items.length))}>{t('game.next')}</button>
          <button type="button" className="btn" aria-pressed={show} onClick={() => setShow((v) => !v)}>{show ? t('game.stop') : t('game.slideshow')}</button>
          <button type="button" className="btn" aria-pressed={zoom} onClick={() => setZoom((z) => !z)}>{t('game.zoom')}</button>
          <button type="button" className="btn" onClick={() => dlg.current?.requestFullscreen?.()}>{t('media.fullscreen')}</button>
          <button type="button" className="btn" onClick={close} aria-label={t('game.close')}><Icon name="close" size={18} /> {t('game.close')}</button>
        </div>
      </dialog>
    </>
  );
}

export function GameDetailPage({ id }: { id: string }) {
  const { t } = usePrefs();
  const game = gameById(id);
  useTitle(game?.name ?? t('game.notFound'));
  if (!game) return <NotFoundPage message={t('game.notFound')} />;
  if (game.release) return <ReleasePage game={game} release={game.release} />;
  if (game.showcase) return <ShowcasePage key={game.id} game={game} info={game.showcase} />;
  if (game.status === 'halted') return <HaltedPage game={game} />;
  const hero = heroOf(game);
  return (
    <div className="page game-detail" data-game={game.id}>
      <nav className="game-topbar" aria-label={t('game.sections')}>
        <Link to="/games">← {t('game.backToList')}</Link>
        <Link to="/">{t('nav.home')}</Link>
      </nav>
      <nav className="game-sections" aria-label={t('game.sections')}>
        {SECTIONS.map((k) => <a key={k} href={`#g-${k}`}>{t(`game.sec.${k}` as MessageKey)}</a>)}
      </nav>
      <header className="game-hero">
        {hero ? <MediaImg m={hero} sizes="(min-width: 1200px) 1100px, 100vw" className="game-hero-img" eager /> : <NoMedia game={game} />}
        <div className="game-hero-title">
          <h1>{game.name}</h1>
          <div className="game-card-meta">
            <StatusBadge game={game} />
            {game.nearRelease && <span className="badge badge-soon">{t('game.nearRelease')}</span>}
            {game.featured && <span className="badge badge-featured">{t('game.featured')}</span>}
          </div>
        </div>
      </header>
      <div className="grid-detail">
        <Panel title={t('game.sec.basic')} id="g-basic">
          <LText as="p" value={game.description} className="game-desc" />
          <dl className="facts">
            <dt>{t('game.release')}</dt><dd>{game.releaseDate ?? t('game.releaseUnset')}</dd>
          </dl>
          {PLAYABLE.has(game.status) && game.playUrl
            ? <a className="btn btn-primary" href={game.playUrl} rel="noopener noreferrer" target="_blank" onClick={() => void sfx('S10')}>{t('game.play')} <Icon name="external" size={16} /></a>
            : <Notice>{t('game.playUnavailable')}</Notice>}
        </Panel>
        <InterestVote gameId={game.id} />
      </div>
      {!!game.videos?.length && <Panel title={t('video.title')} id="g-video"><GameVideos game={game} /></Panel>}
      <Panel title={t('game.gallery')} id="g-media">
        {game.media.length > 0 ? (
          <>
            <p className="muted">{t('game.mediaCaptured')}</p>
            <Gallery game={game} />
          </>
        ) : <NoMedia game={game} />}
      </Panel>
      <GameExtras game={game} />
    </div>
  );
}

/** A stopped project: name, state and one sentence. No pictures, no votes, no empty sections. */
function HaltedPage({ game }: { game: Game }) {
  const { t } = usePrefs();
  return (
    <div className="page halted-page" data-game={game.id}>
      <h1>{game.name}</h1>
      <p><StatusBadge game={game} /></p>
      <LText as="p" value={game.description} />
      <p><Link to="/games">← {t('game.backToList')}</Link></p>
    </div>
  );
}

const SECTIONS = ['basic', 'play', 'world', 'media', 'progress', 'tech', 'online', 'support', 'rights'] as const;

/** REV.04 Q103–Q105, Q126–Q130, Q135–Q137: shown only with real, manually entered data; otherwise "not announced". */
function GameExtras({ game }: { game: Game }) {
  const { t, prefs } = usePrefs();
  const L = (x: { ja: string; en?: string | null }) => pickText(prefs.locale, x).text;
  const na = <p className="muted">{t('game.notAnnounced')}</p>;
  return (
    <>
      <Panel title={t('game.sec.play')} id="g-play">{PLAYABLE.has(game.status) && game.playUrl ? <p>{t('game.play')}: <a href={game.playUrl} target="_blank" rel="noopener noreferrer">{game.playUrl}</a></p> : <p className="muted">{t('game.playUnavailable')}</p>}</Panel>
      <Panel title={t('game.sec.world')} id="g-world">{na}</Panel>
      <Panel title={t('game.sec.progress')} id="g-progress">
        {game.progress ? (
          <>
            <p>{L(game.progress.stage)} — <strong>{game.progress.percent}%</strong> <span className="muted small">({formatDate(prefs.locale, game.progress.updated)})</span></p>
            <progress max={100} value={game.progress.percent} aria-label={L(game.progress.stage)} />
            {!!game.progress.features?.length && <ul>{game.progress.features.map((f, i) => <li key={i}>{L(f.name)}: {f.percent}%</li>)}</ul>}
          </>
        ) : na}
        <h3>{t('game.roadmap')}</h3>
        {game.roadmap?.length ? <ul>{game.roadmap.map((r, i) => <li key={i}>{r.done ? '✔ ' : ''}{L(r.label)}{r.target ? ` — ${formatDate(prefs.locale, r.target)}` : ''}</li>)}</ul> : na}
        <h3>{t('game.schedule')}</h3>
        {game.scheduleChanges?.length ? <ul>{game.scheduleChanges.map((c, i) => <li key={i}>{formatDate(prefs.locale, c.date)}: {c.from ?? '—'} → {c.to ?? t('game.releaseUnset')} ({L(c.reason)})</li>)}</ul> : na}
        <h3>{t('game.updates')}</h3>
        {game.updates?.length ? <ul>{game.updates.map((u) => <li key={u.version}><span className="badge">{t(`game.update.${u.kind}` as MessageKey)}</span> v{u.version} · {formatDate(prefs.locale, u.date)} · {L(u.summary)}</li>)}</ul> : <p className="muted">{t('game.noUpdates')}</p>}
      </Panel>
      <Panel title={t('game.sec.tech')} id="g-tech">
        {game.requirements?.length ? (
          <div className="grid-3">{game.requirements.map((r) => (
            <div key={r.tier}><h3>{t(`game.req.${r.tier}` as MessageKey)}</h3><dl className="facts">{r.items.map((it, i) => <Fragment key={i}><dt>{L(it.label)}</dt><dd>{L(it.value)}</dd></Fragment>)}</dl></div>
          ))}</div>
        ) : na}
      </Panel>
      <Panel title={t('game.sec.online')} id="g-online"><p className="muted">{t('network.unavailable')}</p><Link to="/network">{t('nav.network')}</Link></Panel>
      <Panel title={t('game.sec.support')} id="g-support"><p>{t('game.supportText')} <Link to="/community">{t('nav.community')}</Link></p></Panel>
      <Panel title={t('game.sec.rights')} id="g-rights"><p>{t('game.rightsText')}</p></Panel>
    </>
  );
}
