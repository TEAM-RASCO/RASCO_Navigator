import { usePrefs } from '../app/prefs';
import { Link } from '../app/router';
import { mediaUrl } from '../content';
import { asset, SINGLE, SINGLE_MEDIA_WIDTH } from '../config/build';
import type { Game, GameMedia } from '../content/schema';
import { pickText } from '../i18n';
import { LText, StatusBadge } from './common';

/** Responsive <img> for a reviewed capture (WebP variants only at real captured widths). */
export function MediaImg({ m, sizes, className, eager }: { m: GameMedia; sizes: string; className?: string; eager?: boolean }) {
  const { prefs } = usePrefs();
  const alt = pickText(prefs.locale, m.alt);
  const w = [...m.widths].sort((a, b) => a - b);
  const fallback = w.find((x) => x >= 960) ?? w[w.length - 1];
  if (SINGLE) {
    const one = w.includes(SINGLE_MEDIA_WIDTH) ? SINGLE_MEDIA_WIDTH : fallback;
    return <img className={className} src={asset(mediaUrl(m.src, one))} width={m.width} height={m.height} alt={alt.text} lang={alt.lang} decoding="async" />;
  }
  // Q250 data saver: always the smallest captured width (low quality), no srcset upgrade
  if (prefs.dataSaver) return <img className={className} src={asset(mediaUrl(m.src, w[0]))} width={m.width} height={m.height} alt={alt.text} lang={alt.lang} loading="lazy" decoding="async" />;
  return (
    <img className={className} src={asset(mediaUrl(m.src, fallback))} srcSet={w.map((x) => `${asset(mediaUrl(m.src, x))} ${x}w`).join(', ')} sizes={sizes}
      width={m.width} height={m.height} alt={alt.text} lang={alt.lang} loading={eager ? 'eager' : 'lazy'} decoding="async" />
  );
}

/** Text-only surface for titles with no real media (titles not yet captured, blocked captures). Never looks like a screenshot. */
export function NoMedia({ game, compact }: { game: Game; compact?: boolean }) {
  const { t } = usePrefs();
  return (
    <div className={`nomedia${compact ? ' compact' : ''}`} data-game={game.id}>
      <span className="nomedia-name">{game.name}</span>
      <span className="nomedia-note">{t('game.noMedia')}</span>
    </div>
  );
}

/** Typographic title art for a published work without approved images. Pure CSS: never looks like a screenshot. */
export function KeyArt({ game }: { game: Pick<Game, 'name'> }) {
  const [main, ...rest] = game.name.split(': ');
  return (
    <div className="keyart">
      <span className="keyart-main">{main}</span>
      {rest.length > 0 && <span className="keyart-sub">{rest.join(': ')}</span>}
    </div>
  );
}

export function heroOf(game: Game): GameMedia | undefined {
  return game.media.find((m) => m.kind === 'hero') ?? game.media[0];
}

export function GameCard({ game, size = 'normal', headingLevel = 3 }: { game: Game; size?: 'normal' | 'large'; headingLevel?: 2 | 3 }) {
  const { t } = usePrefs();
  const hero = heroOf(game);
  const H = headingLevel === 2 ? 'h2' : 'h3';
  // a stopped project: one quiet line, no picture area
  if (game.status === 'halted') return (
    <article className="game-card halted" data-game={game.id}>
      <H className="game-card-title"><Link to={`/games/${game.id}`}>{game.name}</Link></H>
      <StatusBadge game={game} />
    </article>
  );
  return (
    <article className={`game-card ${size}`} data-game={game.id}>
      <div className="game-card-media">
        {hero ? <MediaImg m={hero} sizes={size === 'large' ? '(min-width: 1200px) 900px, 100vw' : '(min-width: 900px) 45vw, 100vw'} eager={size === 'large'} /> : game.release ? <KeyArt game={game} /> : <NoMedia game={game} compact={size !== 'large'} />}
      </div>
      <div className="game-card-body">
        <div className="game-card-meta">
          <StatusBadge game={game} />
          {game.nearRelease && <span className="badge badge-soon">{t('game.nearRelease')}</span>}
          {game.featured && <span className="badge badge-featured">{t('game.featured')}</span>}
        </div>
        <H className="game-card-title">{game.name}</H>
        <LText as="p" value={game.description} className="game-card-desc" />
        <p className="game-card-release">{game.releaseDate || game.status !== 'released' ? <>{t('game.release')}: <strong>{game.releaseDate ?? t('game.releaseUnset')}</strong></> : <strong>{t('release.live')}</strong>}</p>
        <Link to={`/games/${game.id}`} className="btn btn-primary" aria-label={`${game.name} — ${t('game.details')}`}>{t('game.details')}</Link>
      </div>
    </article>
  );
}
