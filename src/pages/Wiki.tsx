import { useState } from 'react';
import type React from 'react';
import { asset } from '../config/build';
import { usePrefs } from '../app/prefs';
import { Link } from '../app/router';
import { gameById, wiki } from '../content';
import { MediaImg } from '../ui/GameCard';
import { formatDate, pickText, type MessageKey } from '../i18n';
import { WIKI_CATEGORIES, type LocalText, type WikiArticle } from '../content/schema';
import { ExtLink } from '../ui/ExtLink';
import { parseMarkdown } from '../services/markdown';
import { LText, PageHeader, Panel, useTitle } from '../ui/common';
import { Icon } from '../ui/Icons';
import { NotFoundPage } from './NotFound';
import { pickLocale } from '../services/published';
import { usePublished } from '../services/usePublished';
import { buildWikiZip } from '../services/wikiExport';
import { CacheNotice, MarkdownImage, PublishedArticle, TranslationBadge } from '../ui/Published';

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
      {remote.loading && list.length === 0 && <p className="muted" role="status">{t('content.loading')}</p>}
      <nav className="wiki-cats" aria-label={t('wiki.category')}>
        {WIKI_CATEGORIES.map((c) => <a key={c} href={`#cat-${c}`}>{t(`wiki.cat.${c}` as MessageKey)}</a>)}
      </nav>
      {cms.length > 0 && (
        <Panel title={t('wiki.cat.other')} id="cat-other">
          <ul className="news-list">
            {cms.map((i) => {
              const p = pickLocale(i, prefs.locale);
              return <li key={i.id}><Link to={`/wiki/${i.slug}`}><span className="news-title" lang={p.lang} dir="auto">{p.text.title}</span> <TranslationBadge item={i} /> <span className="muted small">{t('wiki.updated')}: {formatDate(prefs.locale, i.updated_at.slice(0, 10))}</span></Link></li>;
            })}
          </ul>
        </Panel>
      )}
      {WIKI_CATEGORIES.map((c) => {
        const items = list.filter((a) => a.category === c);
        return (
          <Panel key={c} title={t(`wiki.cat.${c}` as MessageKey)} id={`cat-${c}`}>
            {items.length === 0 ? <p className="muted">{t('wiki.catEmpty')}</p> : <ul className="news-list">{items.map((a) => <ArticleRow key={a.id} a={a} />)}</ul>}
          </Panel>
        );
      })}
      {list.some((a) => !a.category) && (
        <Panel title={t('wiki.cat.other')} id="cat-uncategorized"><ul className="news-list">{list.filter((a) => !a.category).map((a) => <ArticleRow key={a.id} a={a} />)}</ul></Panel>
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
  return <BundledArticle key={a.id} a={a} />;
}

function ArticleRow({ a }: { a: WikiArticle }) {
  const { t, prefs } = usePrefs();
  return (
    <li>
      <Link to={`/wiki/${a.id}`}><LText value={a.title} className="news-title" /> {a.status === 'wip' && <span className="badge badge-soon">{t('wiki.wip')}</span>} <span className="muted small">{t('wiki.updated')}: {formatDate(prefs.locale, a.updated)}</span></Link>
    </li>
  );
}

/** [label](/path) and [label](https://…) only; anything else stays plain text. */
function Inline({ text }: { text: string }) {
  const parts = text.split(/(\[[^\]]+\]\((?:\/(?!\/)|https:\/\/)[^)\s]*\))/);
  return <>{parts.map((p, i) => {
    const m = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(p);
    if (!m) return p;
    return m[2].startsWith('/') ? <Link key={i} to={m[2]}>{m[1]}</Link> : <ExtLink key={i} href={m[2]}>{m[1]}</ExtLink>;
  })}</>;
}

function Markdown({ value }: { value: LocalText }) {
  const { prefs } = usePrefs();
  const body = pickText(prefs.locale, value);
  return (
    <div className="rich" lang={body.lang}>
      {parseMarkdown(body.text).map((b, i) => b.type === 'ul'
        ? <ul key={i}>{b.items.map((x, j) => <li key={j}><Inline text={x} /></li>)}</ul>
        : b.type === 'img' ? <MarkdownImage key={i} src={b.src} alt={b.alt} caption={b.caption} />
        : b.type === 'h2' ? <h2 key={i}>{b.text}</h2> : b.type === 'h3' ? <h3 key={i}>{b.text}</h3> : <p key={i}><Inline text={b.text} /></p>)}
    </div>
  );
}

function BundledArticle({ a }: { a: WikiArticle }) {
  const { t, prefs } = usePrefs();
  // spoilers are opt-in for this article view only (never remembered)
  const [full, setFull] = useState(false);
  const L = (x: LocalText) => pickText(prefs.locale, x).text;
  const related = (a.related ?? []).map((id) => wiki.articles.find((x) => x.id === id && x.approvedForPublic)).filter((x) => !!x);
  const cat = a.category;
  // the work's own article carries its official cover art
  const cover = gameById(a.id)?.media.find((m) => m.kind === 'hero');
  return (
    <article className="page article wiki-article">
      <nav className="crumb" aria-label={t('wiki.breadcrumb')}>
        <ol>
          <li><Link to="/">{t('nav.home')}</Link></li>
          <li><Link to="/wiki">{t('nav.wiki')}</Link></li>
          {cat && <li>{t(`wiki.cat.${cat}` as MessageKey)}</li>}
          <li aria-current="page">{L(a.title)}</li>
        </ol>
      </nav>
      <header className="page-header">
        <LText as="h1" value={a.title} />
        {a.status === 'wip' && <p><span className="badge badge-soon">{t('wiki.wip')}</span></p>}
        {a.summary && <LText as="p" value={a.summary} className="lead" />}
        <p className="muted small">{t('wiki.version')} {a.version} · {t('wiki.updated')}: <time dateTime={a.updated}>{formatDate(prefs.locale, a.updated)}</time></p>
      </header>
      {a.spoilers && (
        <div className="spoiler-bar">
          <div role="group" aria-label={t('wiki.spoilerWarn')}>
            <button type="button" className="btn" aria-pressed={!full} onClick={() => setFull(false)}>{t('wiki.spoilerFree')}</button>
            <button type="button" className="btn" aria-pressed={full} onClick={() => setFull(true)}>{t('wiki.spoilerFull')}</button>
          </div>
          <p className="small">{t('wiki.spoilerWarn')}</p>
        </div>
      )}
      <div className="wiki-layout">
        {!!a.infobox?.length && (
          <aside className="infobox" aria-label={t('wiki.info')}>
            <h2>{t('wiki.info')}</h2>
            {cover && <MediaImg m={cover} sizes="280px" />}
            <dl>{a.infobox.map((x, i) => <div key={i}><dt>{L(x.label)}</dt><dd>{x.wiki && x.wiki !== a.id ? <Link to={`/wiki/${x.wiki}`}>{L(x.value)}</Link> : L(x.value)}</dd></div>)}</dl>
          </aside>
        )}
        <div className="wiki-main">
          <Markdown value={a.body} />
          {a.spoilers && full && (
            <section className="spoiler-body" aria-label={t('wiki.spoilerFull')}>
              {a.spoilerBody ? <Markdown value={a.spoilerBody} /> : <p className="muted">{t('wiki.spoilerNone')}</p>}
            </section>
          )}
        </div>
      </div>
      {related.length > 0 && <section aria-labelledby="w-related"><h2 id="w-related">{t('wiki.related')}</h2><ul>{related.map((x) => <li key={x.id}><Link to={`/wiki/${x.id}`}><LText value={x.title} /></Link></li>)}</ul></section>}
      {!!a.sources?.length && <section aria-labelledby="w-sources"><h2 id="w-sources">{t('wiki.sources')}</h2><ul>{a.sources.map((x) => <li key={x.url}><ExtLink href={x.url}>{L(x.label)}</ExtLink></li>)}</ul></section>}
      {cat && <p className="small">{t('wiki.category')}: <Link to="/wiki">{t(`wiki.cat.${cat}` as MessageKey)}</Link></p>}
    </article>
  );
}
