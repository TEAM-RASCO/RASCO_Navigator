import { GameVideos } from '../ui/GameVideos';
import { sfx } from '../app/sound';
import { usePrefs } from '../app/prefs';
import { Link } from '../app/router';
import { wiki } from '../content';
import type { Game, LocalText, ReleaseInfo } from '../content/schema';
import { PLAYABLE } from '../content/status';
import { pickText } from '../i18n';
import { ExtLink } from '../ui/ExtLink';
import { heroOf, KeyArt, MediaImg } from '../ui/GameCard';
import { LText, Panel, StatusBadge } from '../ui/common';
import { SupportUs } from '../ui/SupportUs';
import { Gallery } from './Games';

/** Page of a published work, built from catalog data (`game.release`). */
export function ReleasePage({ game, release }: { game: Game; release: ReleaseInfo }) {
  const { t, prefs } = usePrefs();
  const hero = heroOf(game);
  const shots = game.media.filter((m) => m.kind !== 'hero' && m.kind !== 'thumbnail');
  const L = (x: LocalText) => pickText(prefs.locale, x).text;
  const playable = PLAYABLE.has(game.status) && game.playUrl;
  const list = (items: LocalText[] | null) => items
    ? <ul>{items.map((x, i) => <li key={i}>{L(x)}</li>)}</ul>
    : <p className="muted">{t('release.unconfirmed')}</p>;
  const articles = release.wikiIds.map((id) => wiki.articles.find((a) => a.id === id && a.approvedForPublic)).filter((a) => !!a);
  return (
    <div className="page release-page" data-game={game.id}>
      <nav className="game-topbar" aria-label={t('game.sections')}>
        <Link to="/games">← {t('game.backToList')}</Link>
        <Link to="/">{t('nav.home')}</Link>
      </nav>
      <header className="release-hero">
        {hero ? <MediaImg m={hero} sizes="(min-width: 1200px) 1100px, 100vw" className="game-hero-img" eager /> : <KeyArt game={game} />}
        <div className="release-hero-body">
          <h1>{game.name}</h1>
          <div className="game-card-meta"><StatusBadge game={game} /></div>
          <LText as="p" value={release.tagline} className="release-tagline" />
          <div className="release-actions">
            {playable && <ExtLink className="btn btn-primary release-play" href={game.playUrl!} onClick={() => void sfx('S10')}>PLAY NOW</ExtLink>}
            {release.patchNotesUrl && <ExtLink className="btn" href={release.patchNotesUrl}>{t('release.patch')}</ExtLink>}
          </div>
          {release.ageNotice && <LText as="p" value={release.ageNotice} className="small" />}
          {release.contentWarning && <LText as="p" value={release.contentWarning} className="small" />}
          {!hero && <p className="muted small">{t('release.artNote')}</p>}
        </div>
      </header>
      <div className="grid-detail">
        <Panel title={t('release.overview')} id="r-about">
          {release.overview.map((p, i) => <LText key={i} as="p" value={p} />)}
          <h3>{t('release.features')}</h3>
          {list(release.features)}
        </Panel>
        <Panel title={t('release.facts')} id="r-facts">
          <dl className="facts">{release.facts.map((f, i) => <div key={i}><dt>{L(f.label)}</dt><dd>{L(f.value)}</dd></div>)}</dl>
        </Panel>
      </div>
      {!!game.videos?.length && <Panel title={t('video.title')} id="r-video"><GameVideos game={game} /></Panel>}
      <Panel title={t('game.gallery')} id="r-gallery">
        {shots.length > 0 ? <Gallery game={{ ...game, media: shots }} /> : <p className="muted">{t('release.noMedia')}</p>}
      </Panel>
      <div className="grid-detail">
        <Panel title={t('release.difficulty')} id="r-difficulty">
          <ul className="release-chips">{release.difficulties.map((d) => <li key={d} lang="en">{d}</li>)}</ul>
        </Panel>
        <Panel title={t('release.controls')} id="r-controls">{list(release.controls)}</Panel>
        <Panel title={t('release.environment')} id="r-env">{list(release.environment)}</Panel>
        <Panel title={t('release.wiki')} id="r-wiki">
          <ul>{articles.map((a) => <li key={a.id}><Link to={`/wiki/${a.id}`}><LText value={a.title} /></Link></li>)}</ul>
        </Panel>
        <Panel title={t('release.credits')} id="r-credits">
          <dl className="facts">{release.credits.map((c, i) => <div key={i}><dt>{L(c.role)}</dt><dd>{c.name}</dd></div>)}</dl>
          <p className="muted small">{t('release.rights')}</p>
        </Panel>
        <SupportUs />
      </div>
    </div>
  );
}
