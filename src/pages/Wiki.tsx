import type React from 'react';
import { asset } from '../config/build';
import { usePrefs } from '../app/prefs';
import { Link } from '../app/router';
import { wiki } from '../content';
import { formatDate, pickText } from '../i18n';
import { parseMarkdown } from '../services/markdown';
import { LText, Notice, PageHeader, useTitle } from '../ui/common';
import { Icon } from '../ui/Icons';
import { NotFoundPage } from './NotFound';
import { pickLocale } from '../services/published';
import { usePublished } from '../services/usePublished';
import { buildWikiZip } from '../services/wikiExport';
import { CacheNotice, PublishedArticle, TranslationBadge } from '../ui/Published';

export const WIKI_ZIP = '/downloads/rasco-wiki-public.zip';
export const wikiZipHref = () => asset(WIKI_ZIP);

export function WikiPage() {
  const { t, prefs } = usePrefs();
  const list = wiki.articles.filter((a) => a.approvedForPublic);
  const remote = usePublished('wiki');
  const bundledIds = new Set(list.map((a) => a.id));
  const cms = (remote.set?.items ?? []).filter((i) => !bundledIds.has(i.slug));
  // With the CMS connected, the ZIP is built in the browser from published, public text only (same as this page shows).
  const downloadZip = (e: React.MouseEvent) => {
    if (!remote.configured || !remote.set) return;
    e.preventDefault();
    const blob = buildWikiZip(list, remote.set.items, new Date());
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = 'rasco-wiki-public.zip'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  return (
    <div className="page">
      <PageHeader title={t('wiki.title')} lead={t('wiki.intro')} />
      <CacheNotice set={remote.set} />
      {remote.loading && list.length === 0 ? <p className="muted" role="status">{t('content.loading')}</p> : list.length + cms.length === 0 ? <Notice tone="empty">{t('wiki.empty')}</Notice> : (
        <ul className="news-list">
          {cms.map((i) => {
            const p = pickLocale(i, prefs.locale);
            return <li key={i.id}><Link to={`/wiki/${i.slug}`}><span className="news-title" lang={p.lang} dir="auto">{p.text.title}</span> <TranslationBadge item={i} /> <span className="muted small">{t('wiki.updated')}: {formatDate(prefs.locale, i.updated_at.slice(0, 10))}</span></Link></li>;
          })}
          {list.map((a) => (
            <li key={a.id}><Link to={`/wiki/${a.id}`}><LText value={a.title} className="news-title" /> <span className="muted small">{t('wiki.updated')}: {formatDate(prefs.locale, a.updated)}</span></Link></li>
          ))}
        </ul>
      )}
      <p><a className="btn" href={wikiZipHref()} download="rasco-wiki-public.zip" onClick={downloadZip}><Icon name="downloads" size={20} /> {t('wiki.zip')}</a></p>
      <p className="muted small">{t('wiki.zipNote')}</p>
    </div>
  );
}

export function WikiArticlePage({ id }: { id: string }) {
  const { t, prefs } = usePrefs();
  const a = wiki.articles.find((x) => x.id === id && x.approvedForPublic);
  const remote = usePublished('wiki');
  const cms = !a ? remote.set?.items.find((i) => i.slug === id) : undefined;
  useTitle(a ? pickText(prefs.locale, a.title).text : cms ? null : t('wiki.notFound'));
  if (!a && cms) return <PublishedArticle item={cms} back="/wiki" backLabel={t('wiki.back')} />;
  if (!a && remote.loading) return <p className="page muted" role="status">{t('content.loading')}</p>;
  if (!a) return <NotFoundPage message={t('wiki.notFound')} />;
  const body = pickText(prefs.locale, a.body);
  return (
    <article className="page article">
      <p className="crumb"><Link to="/wiki">← {t('wiki.back')}</Link></p>
      <header className="page-header">
        <LText as="h2" value={a.title} />
        <p className="muted small">{t('wiki.version')} {a.version} · {t('wiki.updated')}: <time dateTime={a.updated}>{formatDate(prefs.locale, a.updated)}</time></p>
      </header>
      <div className="rich" lang={body.lang}>
        {parseMarkdown(body.text).map((b, i) => b.type === 'ul'
          ? <ul key={i}>{b.items.map((x, j) => <li key={j}>{x}</li>)}</ul>
          : b.type === 'h2' ? <h2 key={i}>{b.text}</h2> : b.type === 'h3' ? <h3 key={i}>{b.text}</h3> : <p key={i}>{b.text}</p>)}
      </div>
    </article>
  );
}
