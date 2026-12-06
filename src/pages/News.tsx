import { BASE } from '../config/build';
import { useMemo } from 'react';
import { usePrefs } from '../app/prefs';
import { Link } from '../app/router';
import { newsSorted } from '../content';
import { formatDate } from '../i18n';
import { sanitizeHtml } from '../services/sanitize';
import { LText, Notice, PageHeader, useTitle } from '../ui/common';
import { NotFoundPage } from './NotFound';

export function NewsPage() {
  const { t, prefs } = usePrefs();
  const list = newsSorted();
  return (
    <div className="page">
      <PageHeader title={t('news.title')} />
      {prefs.locale !== 'ja' && <Notice>{t('news.translationHint')}</Notice>}
      {list.length === 0 ? <Notice tone="empty">{t('news.empty')}</Notice> : (
        <ul className="news-list">
          {list.map((a) => (
            <li key={a.id}>
              <Link to={`/news/${a.id}`}>
                <time dateTime={a.date}>{formatDate(prefs.locale, a.date)}</time>
                <LText value={a.title} className="news-title" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ArticlePage({ id }: { id: string }) {
  const { t, prefs } = usePrefs();
  const a = newsSorted().find((x) => x.id === id);
  useTitle(a ? a.title.ja : t('news.notFound'));
  const html = useMemo(() => (a ? sanitizeHtml(a.bodyHtml).replace(/(\s(?:src|href|poster))="\/(?!\/)/g, `$1="${BASE}`) : ''), [a]);
  if (!a) return <NotFoundPage message={t('news.notFound')} />;
  return (
    <article className="page article" lang="ja">
      <p className="crumb"><Link to="/news">← {t('news.back')}</Link></p>
      <header className="page-header">
        <LText as="h2" value={a.title} />
        <time dateTime={a.date}>{formatDate(prefs.locale, a.date)}</time>
      </header>
      {prefs.locale !== 'ja' && <Notice>{t('news.translationHint')}</Notice>}
      {a.image && <img className="article-img" src={a.image.src} alt={a.image.alt.ja} width={a.image.width} height={a.image.height} loading="lazy" />}
      <div className="rich" dangerouslySetInnerHTML={{ __html: html }} />
      {!!a.attachments?.length && (
        <section>
          <h2>{t('news.attachments')}</h2>
          <ul>{a.attachments.map((f) => <li key={f.href}><a href={f.href} download>{f.label}</a></li>)}</ul>
        </section>
      )}
    </article>
  );
}
