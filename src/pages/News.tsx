import { BASE } from '../config/build';
import { useMemo } from 'react';
import { usePrefs } from '../app/prefs';
import { Link } from '../app/router';
import { newsSorted } from '../content';
import { formatDate } from '../i18n';
import { sanitizeHtml } from '../services/sanitize';
import { LText, Notice, PageHeader, useTitle } from '../ui/common';
import { NotFoundPage } from './NotFound';
import { pickLocale } from '../services/published';
import { usePublished } from '../services/usePublished';
import { Byline, CacheNotice, PublishedArticle, TranslationBadge } from '../ui/Published';

export function NewsPage() {
  const { t, prefs } = usePrefs();
  const list = newsSorted();
  const remote = usePublished('news');
  const bundledIds = new Set(list.map((a) => a.id));
  const cms = (remote.set?.items ?? []).filter((i) => !bundledIds.has(i.slug));
  return (
    <div className="page">
      <PageHeader title={t('news.title')} />
      {prefs.locale !== 'ja' && <Notice>{t('news.translationHint')}</Notice>}
      <CacheNotice set={remote.set} />
      {remote.loading && list.length === 0 ? <p className="muted" role="status">{t('content.loading')}</p> : list.length + cms.length === 0 ? <Notice tone="empty">{t('news.empty')}</Notice> : (
        <ul className="news-list">
          {cms.map((i) => {
            const p = pickLocale(i, prefs.locale);
            return (
              <li key={i.id}>
                <Link to={`/news/${i.slug}`}>
                  <time dateTime={i.published_at}>{formatDate(prefs.locale, i.published_at.slice(0, 10))}</time>
                  <span className="news-title" lang={p.lang} dir="auto">{p.text.title}</span> <TranslationBadge item={i} />
                </Link>
                <Byline item={i} />
              </li>
            );
          })}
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
  const remote = usePublished('news');
  const cms = !a ? remote.set?.items.find((i) => i.slug === id) : undefined;
  useTitle(a ? a.title.ja : cms ? null : t('news.notFound'));
  const html = useMemo(() => (a ? sanitizeHtml(a.bodyHtml).replace(/(\s(?:src|href|poster))="\/(?!\/)/g, `$1="${BASE}`) : ''), [a]);
  if (!a && cms) return <PublishedArticle item={cms} back="/news" backLabel={t('news.back')} />;
  if (!a && remote.loading) return <p className="page muted" role="status">{t('content.loading')}</p>;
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
