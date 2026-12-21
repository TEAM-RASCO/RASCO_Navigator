import { Reactions } from '../ui/Reactions';
import { BASE } from '../config/build';
import { useMemo, useState } from 'react';
import { usePrefs } from '../app/prefs';
import { Link } from '../app/router';
import { newsSorted } from '../content';
import { formatDate, type MessageKey } from '../i18n';
import { describeInstant } from '../services/time';
import { mediaUrls, removeArticle, saveArticle, savedIds } from '../services/offline';
import { NEWS_CATEGORIES, relatedArticles, type NewsArticle, type NewsCategory } from '../content/schema';
import { AuthorName } from './Info';
import { withBase, SINGLE } from '../config/build';
import { sanitizeHtml } from '../services/sanitize';
import { LText, Notice, PageHeader, useTitle } from '../ui/common';
import { NotFoundPage } from './NotFound';
import { pickLocale } from '../services/published';
import { usePublished } from '../services/usePublished';
import { Byline, CacheNotice, PublishedArticle, TranslationBadge } from '../ui/Published';

function NewsMeta({ a }: { a: NewsArticle }) {
  const { t } = usePrefs();
  return (
    <span className="news-meta">
      <span className="badge">{t(`newscat.${a.category ?? 'official'}` as MessageKey)}</span>
      {a.top && <span className="badge badge-featured">{t('news.top')}</span>}
      {a.pinned && <span className="badge badge-soon">{t('news.pinned')}</span>}
    </span>
  );
}

export function NewsPage() {
  const { t, prefs } = usePrefs();
  const [cat, setCat] = useState<NewsCategory | ''>('');
  const all = newsSorted();
  const list = all.filter((a) => !cat || (a.category ?? 'official') === cat);
  const top = all.find((a) => a.top);
  const remote = usePublished('news');
  const bundledIds = new Set(list.map((a) => a.id));
  const cms = (remote.set?.items ?? []).filter((i) => !bundledIds.has(i.slug));
  return (
    <div className="page">
      <PageHeader title={t('news.title')} />
      {prefs.locale !== 'ja' && <Notice>{t('news.translationHint')}</Notice>}
      <CacheNotice set={remote.set} />
      <div className="newscat-tabs" role="group" aria-label={t('news.categoryFilter')}>
        <button type="button" className="btn-mini" aria-pressed={cat === ''} onClick={() => setCat('')}>{t('newscat.all')}</button>
        {NEWS_CATEGORIES.map((c) => <button key={c} type="button" className="btn-mini" aria-pressed={cat === c} onClick={() => setCat(c)}>{t(`newscat.${c}` as MessageKey)}</button>)}
      </div>
      {top && !cat && (
        <section className="panel news-top" aria-labelledby="news-top-h"><div className="panel-body">
          <p className="muted small" id="news-top-h">{t('news.top')}</p>
          <h2><Link to={`/news/${top.id}`}><LText value={top.title} /></Link></h2>
          <time dateTime={top.date}>{formatDate(prefs.locale, top.date)}</time>
        </div></section>
      )}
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
              <NewsMeta a={a} />
              {!!a.authorIds?.length && <p className="byline muted small">{t('content.by')}: {a.authorIds.map((id, i) => <span key={id}>{i ? '、' : ''}<AuthorName id={id} /></span>)}</p>}
            </li>
          ))}
        </ul>
      )}
      <p className="small">{!SINGLE && <a href={withBase('/feed.xml')} type="application/rss+xml">{t('news.rss')}</a>} · <span className="muted">{t('news.viewsUnavailable')}</span></p>
    </div>
  );
}

function ShareUrl() {
  const { t } = usePrefs();
  const [done, setDone] = useState(false);
  return <button type="button" className="btn-mini" onClick={async () => { try { await navigator.clipboard.writeText(location.href); setDone(true); } catch { /* clipboard blocked */ } }}>{done ? t('news.shared') : t('news.share')}</button>;
}

const localZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } };

/** Q242: scheduled publication time in the reader's local time and UTC */
function PublishedAt({ iso }: { iso: string }) {
  const { t } = usePrefs();
  return <p className="muted small">{t('news.publishedAt')}: <span dir="ltr">{describeInstant(iso, localZone())}</span></p>;
}

/** Q250: with data saver on, images load only when asked */
function SaverImage({ src, alt, width, height, className }: { src: string; alt: string; width: number; height: number; className?: string }) {
  const { t, prefs } = usePrefs();
  const [show, setShow] = useState(!prefs.dataSaver);
  if (!show) return <button type="button" className="btn saver-placeholder" onClick={() => setShow(true)} style={{ aspectRatio: `${width} / ${height}` }}>{t('saver.loadImage')}</button>;
  return <img className={className} src={src} alt={alt} width={width} height={height} loading="lazy" />;
}

function SaveOffline({ a, html }: { a: NewsArticle; html: string }) {
  const { t } = usePrefs();
  const [saved, setSaved] = useState(() => savedIds().includes(a.id));
  const [busy, setBusy] = useState(false);
  if (SINGLE || !('caches' in window)) return null;
  return <button type="button" className="btn-mini" disabled={busy} aria-pressed={saved} onClick={async () => {
    setBusy(true);
    if (saved) { await removeArticle(a.id); setSaved(false); } else setSaved(await saveArticle(a.id, mediaUrls(html, a.image?.src && withBase(a.image.src), location.origin)));
    setBusy(false);
  }}>{saved ? t('offline.saved') : t('offline.save')}</button>;
}

export function ArticlePage({ id }: { id: string }) {
  const { t, prefs } = usePrefs();
  const a = newsSorted().find((x) => x.id === id);
  const remote = usePublished('news');
  const cms = !a ? remote.set?.items.find((i) => i.slug === id) : undefined;
  useTitle(a ? a.title.ja : cms ? null : t('news.notFound'));
  const [lang, setLang] = useState<'ja' | 'en'>(() => (prefs.locale !== 'ja' && a?.bodyHtmlEn ? 'en' : 'ja'));
  const body = a ? (lang === 'en' && a.bodyHtmlEn ? a.bodyHtmlEn : a.bodyHtml) : '';
  const html = useMemo(() => (body ? sanitizeHtml(body).replace(/(\s(?:src|href|poster))="\/(?!\/)/g, `$1="${BASE}`) : ''), [body]);
  if (!a && cms) return <PublishedArticle item={cms} back="/news" backLabel={t('news.back')} />;
  if (!a && remote.loading) return <p className="page muted" role="status">{t('content.loading')}</p>;
  if (!a) return <NotFoundPage message={t('news.notFound')} />;
  return (
    <article className="page article" lang={lang}>
      <p className="crumb"><Link to="/news">← {t('news.back')}</Link></p>
      <header className="page-header">
        <LText as="h2" value={a.title} />
        <time dateTime={a.date}>{formatDate(prefs.locale, a.date)}</time> <NewsMeta a={a} /> <ShareUrl /> <SaveOffline a={a} html={html} />
        {a.publishAt && <PublishedAt iso={a.publishAt} />}
        {!!a.authorIds?.length && <p className="byline muted small">{t('content.by')}: {a.authorIds.map((id, i) => <span key={id}>{i ? '、' : ''}<AuthorName id={id} /></span>)}</p>}
      </header>
      {a.bodyHtmlEn ? (
        <div className="seg" role="group" aria-label={t('news.articleLang')}>
          <button type="button" className="btn-mini" aria-pressed={lang === 'ja'} onClick={() => setLang('ja')} lang="ja">日本語（原文）</button>
          <button type="button" className="btn-mini" aria-pressed={lang === 'en'} onClick={() => setLang('en')} lang="en">English</button>
        </div>
      ) : prefs.locale !== 'ja' && <Notice>{t('news.untranslated')} {t('news.translationHint')}</Notice>}
      {a.image && <SaverImage className="article-img" src={a.image.src} alt={lang === 'en' && a.image.alt.en ? a.image.alt.en : a.image.alt.ja} width={a.image.width} height={a.image.height} />}
      <div className="rich" dangerouslySetInnerHTML={{ __html: html }} />
      {!!a.attachments?.length && (
        <section>
          <h2>{t('news.attachments')}</h2>
          <ul>{a.attachments.map((f) => <li key={f.href}><a href={f.href} download>{f.label}</a></li>)}</ul>
        </section>
      )}
      {!!a.history?.length && (
        <section><h2>{t('news.history')}</h2>
          <ol className="small">{a.history.map((h) => <li key={h.version}>v{h.version} · <time dateTime={h.date}>{formatDate(prefs.locale, h.date)}</time> · {h.summary}</li>)}</ol>
        </section>
      )}
      <Reactions kind="news" id={a.id} path={`/news/${a.id}`} />
      <Related a={a} />
    </article>
  );
}

function Related({ a }: { a: NewsArticle }) {
  const { t, prefs } = usePrefs();
  const rel = relatedArticles(a, newsSorted());
  if (!rel.length) return null;
  return (
    <section><h2>{t('news.related')}</h2>
      <ul className="news-list compact">{rel.map((r) => <li key={r.id}><Link to={`/news/${r.id}`}><time dateTime={r.date}>{formatDate(prefs.locale, r.date)}</time> <LText value={r.title} /></Link></li>)}</ul>
    </section>
  );
}
