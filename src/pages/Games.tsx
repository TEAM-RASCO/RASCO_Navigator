import { sfx } from '../app/sound';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePrefs } from '../app/prefs';
import { Link } from '../app/router';
import { gameById, gamesSorted } from '../content';
import type { Game } from '../content/schema';
import { pickText } from '../i18n';
import { GameCard, MediaImg, NoMedia, heroOf } from '../ui/GameCard';
import { LText, Notice, PageHeader, Panel, StatusBadge, useTitle } from '../ui/common';
import { Icon } from '../ui/Icons';
import { InterestVote } from '../ui/InterestVote';
import { NotFoundPage } from './NotFound';

export function GamesPage() {
  const { t } = usePrefs();
  return (
    <div className="page">
      <PageHeader title={t('games.title')} lead={t('games.intro')} />
      <div className="grid-games">
        {gamesSorted().map((g) => <GameCard key={g.id} game={g} headingLevel={2} />)}
      </div>
    </div>
  );
}

function Gallery({ game }: { game: Game }) {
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
  const cur = open === null ? null : items[open];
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
          <figure>
            <MediaImg m={cur} sizes="100vw" eager />
            <LText as="figcaption" value={cur.caption} />
          </figure>
        )}
        <div className="lightbox-ctl">
          <button type="button" className="btn" onClick={() => setOpen((i) => (i === null ? i : (i - 1 + items.length) % items.length))}>{t('game.prev')}</button>
          <span aria-live="polite">{open === null ? '' : `${open + 1} / ${items.length}`}</span>
          <button type="button" className="btn" onClick={() => setOpen((i) => (i === null ? i : (i + 1) % items.length))}>{t('game.next')}</button>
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
  const hero = heroOf(game);
  return (
    <div className="page game-detail" data-game={game.id}>
      <p className="crumb"><Link to="/games">← {t('game.backToList')}</Link></p>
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
        <Panel title={t('game.overview')} id="g-overview">
          <LText as="p" value={game.description} className="game-desc" />
          <dl className="facts">
            <dt>{t('game.release')}</dt><dd>{game.releaseDate ?? t('game.releaseUnset')}</dd>
          </dl>
          {game.status === 'released' && game.playUrl
            ? <a className="btn btn-primary" href={game.playUrl} rel="noopener noreferrer" target="_blank" onClick={() => void sfx('S10')}>{t('game.play')} <Icon name="external" size={16} /></a>
            : <Notice>{t('game.playUnavailable')}</Notice>}
        </Panel>
        <InterestVote gameId={game.id} />
      </div>
      <Panel title={t('game.gallery')} id="g-gallery">
        {game.media.length > 0 ? (
          <>
            <p className="muted">{t('game.mediaCaptured')}</p>
            <Gallery game={game} />
          </>
        ) : <NoMedia game={game} />}
      </Panel>
    </div>
  );
}
