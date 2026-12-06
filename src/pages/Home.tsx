import { asset } from '../config/build';
import { usePrefs } from '../app/prefs';
import { Link } from '../app/router';
import { featuredGames, nearReleaseGames, newsSorted } from '../content';
import { formatDate } from '../i18n';
import { GameCard } from '../ui/GameCard';
import { LText, Notice, Panel, useTitle } from '../ui/common';
import { greetingKey } from '../ui/Startup';
import { NAV } from '../ui/Sidebar';
import { Icon } from '../ui/Icons';

export function HomePage() {
  const { t, prefs } = usePrefs();
  useTitle(null);
  const soon = nearReleaseGames();
  const featured = featuredGames();
  const latest = newsSorted().slice(0, 3);
  return (
    <div className="page home">
      <section className="home-hero" aria-labelledby="home-title">
        <div className="home-hero-art">
          <img src={asset("/brand/rasco-landscape.jpg")} alt="TEAM RASCO" width={1536} height={864} decoding="async" />
        </div>
        <div className="home-hero-text">
          <p className="home-greet">{t(greetingKey(new Date().getHours()))}</p>
          <h1 id="home-title">RASCO Navigator</h1>
          <p className="home-slogan" lang="en">MAKE WORLDS. MOVE PEOPLE.</p>
          <p className="home-tagline">{t('site.tagline')}</p>
        </div>
      </section>

      <Panel title={t('home.upcoming')} id="h-soon" className="panel-soon">
        <div className="grid-2">
          {soon.map((g) => <GameCard key={g.id} game={g} />)}
        </div>
      </Panel>

      {featured.map((g) => (
        <Panel key={g.id} title={t('home.featured')} id={`h-feat-${g.id}`} className="panel-featured">
          <GameCard game={g} size="large" />
        </Panel>
      ))}

      <div className="grid-2 home-lower">
        <Panel title={t('home.latestNews')} id="h-news">
          {latest.length === 0 ? <Notice tone="empty">{t('news.empty')}</Notice> : (
            <ul className="news-list compact">
              {latest.map((a) => (
                <li key={a.id}><Link to={`/news/${a.id}`}><time dateTime={a.date}>{formatDate(prefs.locale, a.date)}</time> <LText value={a.title} /></Link></li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title={t('home.quick')} id="h-quick">
          <ul className="quick-links">
            {NAV.filter((n) => n.id !== 'home').map((n) => (
              <li key={n.id}><Link to={n.to}><Icon name={n.icon} size={22} /> {t(n.label)}</Link></li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
