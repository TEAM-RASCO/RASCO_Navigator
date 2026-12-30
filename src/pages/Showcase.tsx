// Large promotional page of one work, built from catalog data (`game.showcase`): full-width pictures from the game,
// characters cut out at the edges of the page, the text beside them.
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import '../styles/showcase.css';
import { usePrefs } from '../app/prefs';
import { Link } from '../app/router';
import { asset, SINGLE } from '../config/build';
import { mediaUrl } from '../content';
import type { Game, GameCutout, GameMedia, LocalText, ShowcaseInfo } from '../content/schema';
import { pickText } from '../i18n';
import { ExtLink } from '../ui/ExtLink';
import { MediaImg } from '../ui/GameCard';
import { GameVideos } from '../ui/GameVideos';
import { InterestVote } from '../ui/InterestVote';
import { LText, StatusBadge } from '../ui/common';
import { Gallery } from './Games';

const TABS = ['about', 'rides', 'world', 'modes'] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL: Record<Tab, LocalText> = {
  about: { ja: 'ゲーム紹介', en: 'About' }, rides: { ja: '乗り物と武器', en: 'Rides & guns' }, world: { ja: '街', en: 'The city' }, modes: { ja: '遊び方', en: 'Modes' },
};
const TXT = {
  nav: { ja: 'このページの見出し', en: 'Sections of this page' },
  film: { ja: 'プレイ映像', en: 'Gameplay' },
  shots: { ja: 'スクリーンショット', en: 'Screenshots' },
  facts: { ja: '基本情報', en: 'At a glance' },
  news: { ja: 'ニュースを見る', en: 'Read the news' },
  community: { ja: 'コミュニティへ', en: 'Join the community' },
  assets: { ja: '3Dモデルのクレジット', en: '3D model credits' },
  look: { ja: 'スクリーンショットを見る', en: 'See the screenshots' },
} satisfies Record<string, LocalText>;

/** Link to a part of this page. The address stays as it is: the single-file build uses the hash for its pages. */
function Jump({ to, children, ...rest }: { to: string; children: ReactNode; className?: string; 'aria-current'?: 'true' }) {
  const go = (e: MouseEvent) => {
    const el = document.getElementById(to);
    if (!el || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    el.scrollIntoView({ behavior: document.documentElement.dataset.motion === 'full' ? 'smooth' : 'auto' });
    el.tabIndex = -1;
    el.focus({ preventScroll: true });
  };
  return <a href={`#${to}`} onClick={go} {...rest}>{children}</a>;
}

/** Cut-out picture: one file in the single-file build, the smallest one in data saver mode. */
function Cut({ c, className, sizes, eager }: { c: GameCutout; className?: string; sizes: string; eager?: boolean }) {
  const { prefs } = usePrefs();
  const w = [...c.widths].sort((a, b) => a - b), alt = c.alt ? pickText(prefs.locale, c.alt) : null;
  const one = prefs.dataSaver || SINGLE, pick = SINGLE || !prefs.dataSaver ? w[w.length - 1] : w[0];
  return (
    <img className={className} src={asset(mediaUrl(c.src, pick))} srcSet={one ? undefined : w.map((x) => `${asset(mediaUrl(c.src, x))} ${x}w`).join(', ')} sizes={one ? undefined : sizes}
      width={c.width} height={c.height} alt={alt?.text ?? ''} lang={alt?.lang} loading={eager ? 'eager' : 'lazy'} decoding="async" draggable={false} />
  );
}

const ICONS: Record<ShowcaseInfo['modes']['cards'][number]['icon'], ReactNode> = {
  story: <><path d="M6 8h28v24H6z" /><path d="M20 8v24M10 14h6M10 19h6M24 14h6M24 19h6" /></>,
  roam: <><circle cx="20" cy="20" r="14" /><path d="m25 15-3 7-7 3 3-7z" /></>,
  match: <><circle cx="20" cy="20" r="11" /><path d="M20 4v10M20 26v10M4 20h10M26 20h10" /></>,
  heist: <><path d="M6 9h28v22H6z" /><circle cx="20" cy="20" r="6" /><path d="M20 14v12M14 20h12M9 31v4M31 31v4" /></>,
};

/** Large picture with a row of small ones below; the choice changes the picture. */
function Places({ shots }: { shots: GameMedia[] }) {
  const { prefs } = usePrefs();
  const [i, setI] = useState(0);
  const cur = shots[i];
  return (
    <div className="sc-places">
      <figure className="sc-places-main" key={cur.captureId}>
        <MediaImg m={cur} sizes="(min-width: 1200px) 1100px, 100vw" />
        <figcaption aria-live="polite"><LText value={cur.caption} /></figcaption>
      </figure>
      <ul className="sc-places-row">
        {shots.map((m, k) => (
          <li key={m.captureId}>
            <button type="button" aria-pressed={k === i} aria-label={pickText(prefs.locale, m.caption).text} onClick={() => setI(k)}>
              <MediaImg m={{ ...m, alt: { ja: '', en: '' } }} sizes="200px" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ShowcasePage({ game, info }: { game: Game; info: ShowcaseInfo }) {
  const { t, prefs } = usePrefs();
  const L = (x: LocalText) => pickText(prefs.locale, x).text;
  const shot = (id: string) => game.media.find((m) => m.captureId === id)!;
  const cut = (id: string) => game.cutouts!.find((c) => c.captureId === id)!;
  const root = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<Tab | null>(null);

  // the section in the middle of the screen is marked in the bar; pictures come in when they are reached
  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === 'undefined') { el?.classList.add('sc-still'); return; }
    const inView = new Set<Tab>();
    const mark = new IntersectionObserver((es) => {
      for (const e of es) { const id = (e.target as HTMLElement).dataset.tab as Tab; if (e.isIntersecting) inView.add(id); else inView.delete(id); }
      setTab(TABS.find((x) => inView.has(x)) ?? null);
    }, { rootMargin: '-45% 0px -50% 0px' });
    el.querySelectorAll('[data-tab]').forEach((x) => mark.observe(x));
    const come = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { e.target.classList.add('is-in'); come.unobserve(e.target); } }, { rootMargin: '0px 0px -12% 0px' });
    el.querySelectorAll('.sc-in').forEach((x) => come.observe(x));
    return () => { mark.disconnect(); come.disconnect(); };
  }, [game.id]);

  // the pictures of the city are already shown above
  const rest = { ...game, media: game.media.filter((m) => !info.world.shots.includes(m.captureId)) };
  const logo = <><span className="sc-logo-a">{info.logo[0]}</span> <span className="sc-logo-b">{info.logo[1]}</span></>;
  const two = (h: [string, string]) => <h2 className="sc-two" lang="en">{h[0]} <span>{h[1]}</span></h2>;

  return (
    <div className="page sc" data-game={game.id} ref={root}>
      <nav className="game-topbar sc-back" aria-label={t('game.sections')}>
        <Link to="/games">← {t('game.backToList')}</Link>
        <Link to="/">{t('nav.home')}</Link>
      </nav>

      <header className="sc-hero">
        <MediaImg m={{ ...shot(info.backdrop), alt: { ja: '', en: '' } }} sizes="100vw" className="sc-hero-bg" eager />
        <Cut c={cut(info.heroCast[0])} className="sc-hero-cast sc-hero-l" sizes="(min-width: 900px) 420px, 45vw" eager />
        <Cut c={cut(info.heroCast[1])} className="sc-hero-cast sc-hero-r" sizes="(min-width: 900px) 520px, 50vw" eager />
        <div className="sc-hero-body">
          <StatusBadge game={game} />
          <h1 className="sc-logo" lang="en">{logo}</h1>
          <LText as="p" value={info.tagline} className="sc-tagline" />
          <p className="sc-actions">
            <Jump className="sc-btn" to="sc-shots">{L(TXT.look)}</Jump>
            <Link className="sc-btn sc-btn-ghost" to="/news">{L(TXT.news)}</Link>
          </p>
        </div>
      </header>

      <section className="sc-explore">
        {two(info.explore.head)}
        <LText as="p" value={info.explore.sub} className="sc-sub" />
        <LText as="p" value={info.explore.body} className="sc-lead" />
        {!!game.videos?.length && <div className="sc-film" role="group" aria-label={L(TXT.film)}><GameVideos game={game} /></div>}
      </section>

      <nav className="sc-tabs" aria-label={L(TXT.nav)}>
        <span className="sc-logo sc-logo-s" aria-hidden="true">{logo}</span>
        <ul>{TABS.map((x) => <li key={x}><Jump to={`sc-${x}`} aria-current={tab === x ? 'true' : undefined}>{L(TAB_LABEL[x])}</Jump></li>)}</ul>
      </nav>

      <div data-tab="about" id="sc-about">
        <section className="sc-row sc-row-l">
          <div className="sc-stand sc-in"><Cut c={cut(info.about.cast)} sizes="(min-width: 900px) 420px, 60vw" /></div>
          <div className="sc-text">
            <LText as="h2" value={info.about.title} className="sc-h" />
            {info.about.body.map((p, i) => <LText key={i} as="p" value={p} />)}
            <ul className="sc-numbers">{info.about.numbers.map((n) => <li key={n.value}><strong>{n.value}</strong> <LText value={n.label} /></li>)}</ul>
          </div>
        </section>
        <ul className="sc-band">{info.band.map((n) => <li key={n.value}><strong>{n.value}</strong><LText value={n.label} /></li>)}</ul>
        <figure className="sc-art"><MediaImg m={shot(info.art)} sizes="100vw" /></figure>
      </div>

      <div data-tab="rides" id="sc-rides">
        <LText as="h2" value={info.rides.title} className="sc-h sc-h-c" />
        <section className="sc-row sc-row-cars">
          <div className="sc-cars sc-in">{info.rides.cars.map((id, i) => <Cut key={id} c={cut(id)} className={`sc-car sc-car-${i + 1}`} sizes="(min-width: 900px) 620px, 80vw" />)}</div>
          <div className="sc-text"><LText as="h3" value={info.rides.head} className="sc-h3" /><LText as="p" value={info.rides.body} /></div>
        </section>
        <section className="sc-row sc-row-r">
          <div className="sc-text">
            <LText as="h3" value={info.guns.head} className="sc-h3" />
            <LText as="p" value={info.guns.body} />
            <ul className="sc-rack">
              {info.guns.rack.map((g) => <li key={g.name}><span className="sc-rack-pic"><Cut c={cut(g.cutout)} sizes="220px" /></span><strong lang="en">{g.name}</strong><LText value={g.kind} /></li>)}
            </ul>
          </div>
          <div className="sc-stand sc-stand-wide sc-in"><Cut c={cut(info.guns.cast)} sizes="(min-width: 900px) 640px, 80vw" /></div>
        </section>
      </div>

      <div data-tab="world" id="sc-world">
        <section className="sc-world">
          <LText as="h2" value={info.world.title} className="sc-h" />
          <LText as="p" value={info.world.body} className="sc-lead" />
          <Places shots={info.world.shots.map(shot)} />
        </section>
        <section className="sc-law" style={{ '--sc-law-bg': `url("${asset(mediaUrl(shot(info.law.backdrop).src, prefs.dataSaver && !SINGLE ? 480 : 960))}")` } as CSSProperties}>
          <div className="sc-text"><LText as="h2" value={info.law.title} className="sc-h" /><LText as="p" value={info.law.body} /><p className="sc-stars" aria-hidden="true">★★★★★</p></div>
          <div className="sc-stand sc-stand-wide sc-in"><Cut c={cut(info.law.cast)} sizes="(min-width: 900px) 520px, 70vw" /></div>
        </section>
      </div>

      <div data-tab="modes" id="sc-modes">
        <section className="sc-modes">
          <div className="sc-modes-head">
            <Cut c={cut(info.modes.cast[0])} className="sc-in" sizes="(min-width: 900px) 340px, 40vw" />
            <div><LText as="h2" value={info.modes.title} className="sc-h" /><LText as="p" value={info.modes.body} /></div>
            <Cut c={cut(info.modes.cast[1])} className="sc-in" sizes="(min-width: 900px) 420px, 45vw" />
          </div>
          <ul className="sc-cards">
            {info.modes.cards.map((c) => (
              <li key={c.icon}>
                <svg viewBox="0 0 40 40" width="44" height="44" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round">{ICONS[c.icon]}</svg>
                <LText as="h3" value={c.title} /><LText as="p" value={c.body} />
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="sc-wide" id="sc-shots">
        <LText as="h2" value={TXT.shots} className="sc-h" />
        <Gallery game={rest} />
        <LText as="p" value={info.notice} className="sc-note" />
      </section>

      <section className="sc-wide sc-facts">
        <div>
          <LText as="h2" value={TXT.facts} className="sc-h" />
          <dl>{info.facts.map((f, i) => <div key={i}><dt>{L(f.label)}</dt><dd>{L(f.value)}</dd></div>)}</dl>
        </div>
        <InterestVote gameId={game.id} />
      </section>

      <section className="sc-join">
        <div className="sc-join-text">
          {two(info.join.head)}
          <LText as="p" value={info.join.body} />
          <p className="sc-actions">
            <Link className="sc-btn sc-btn-dark" to="/news">{L(TXT.news)}</Link>
            <Link className="sc-btn sc-btn-ghost" to="/community">{L(TXT.community)}</Link>
          </p>
        </div>
        <div className="sc-join-pic sc-in"><Cut c={cut(info.join.cast)} className="sc-join-cast" sizes="(min-width: 900px) 320px, 45vw" /><Cut c={cut(info.join.ride)} className="sc-join-ride" sizes="(min-width: 900px) 620px, 75vw" /></div>
      </section>

      <details className="sc-credits">
        <summary>{L(TXT.assets)}</summary>
        <LText as="p" value={info.assetNote} />
        <ul>{info.assets.map((a) => <li key={a.url}><ExtLink href={a.url}>{a.title}</ExtLink> — {a.author}</li>)}</ul>
        <p><ExtLink href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</ExtLink></p>
      </details>
    </div>
  );
}
