import { Reactions } from './Reactions';
import { usePrefs } from '../app/prefs';
import { Link } from '../app/router';
import { formatDate } from '../i18n';
import { parseMarkdown } from '../services/markdown';
import { pickLocale, type PublishedItem, type PublishedSet } from '../services/published';
import { Notice, useTitle } from './common';

export const MarkdownImage = ({ src, alt, caption }: { src: string; alt: string; caption: string }) => <figure><img src={src} alt={alt} loading="lazy" decoding="async" />{caption && <figcaption>{caption}</figcaption>}</figure>;
export function MarkdownBody({ md, lang }: { md: string; lang: string }) {
  return (
    <div className="rich" lang={lang} dir="auto">
      {parseMarkdown(md).map((b, i) => b.type === 'ul'
        ? <ul key={i}>{b.items.map((x, j) => <li key={j}>{x}</li>)}</ul>
        : b.type === 'img' ? <MarkdownImage key={i} src={b.src} alt={b.alt} caption={b.caption} />
        : b.type === 'h2' ? <h2 key={i}>{b.text}</h2> : b.type === 'h3' ? <h3 key={i}>{b.text}</h3> : <p key={i}>{b.text}</p>)}
    </div>
  );
}

/** Public author line: approved display name and public title only (never e-mail or account details). */
export function Byline({ item }: { item: PublishedItem }) {
  const { t, prefs } = usePrefs();
  const updated = item.updated_at && item.updated_at.slice(0, 10) !== item.published_at.slice(0, 10);
  return (
    <p className="byline muted small">
      <span>{t('content.by')}: {item.author ? <span dir="auto">{item.author.display_name}{item.author.title_label ? `（${item.author.title_label}）` : ''}</span> : t('content.authorUnknown')}</span>
      {' · '}<span>{t('content.published')}: <time dateTime={item.published_at}>{formatDate(prefs.locale, item.published_at.slice(0, 10))}</time></span>
      {updated && <>{' · '}<span>{t('wiki.updated')}: <time dateTime={item.updated_at}>{formatDate(prefs.locale, item.updated_at.slice(0, 10))}</time></span></>}
    </p>
  );
}

export function TranslationBadge({ item }: { item: PublishedItem }) {
  const { t, prefs } = usePrefs();
  const p = pickLocale(item, prefs.locale);
  if (p.provisional) return <span className="badge badge-provisional">{t('content.provisional')}</span>;
  if (p.fallback) return <span className="badge badge-original">{t('content.originalJa')}</span>;
  return null;
}

export function CacheNotice({ set }: { set: PublishedSet | null }) {
  const { t, prefs } = usePrefs();
  if (!set?.fromCache) return null;
  return <Notice tone="warn">{set.fetchedAt ? `${t('content.cached')} ${formatDate(prefs.locale, set.fetchedAt.slice(0, 10))}` : t('content.unreachable')}</Notice>;
}

export function PublishedArticle({ item, back, backLabel }: { item: PublishedItem; back: string; backLabel: string }) {
  const { prefs } = usePrefs();
  const p = pickLocale(item, prefs.locale);
  useTitle(p.text.title);
  return (
    <article className="page article">
      <p className="crumb"><Link to={back}>← {backLabel}</Link></p>
      <header className="page-header">
        <h2 lang={p.lang} dir="auto">{p.text.title} <TranslationBadge item={item} /></h2>
        <Byline item={item} />
      </header>
      <MarkdownBody md={p.text.body_md} lang={p.lang} />
      {item.kind === 'news' && <Reactions kind="news" id={item.slug} path={`/news/${item.slug}`} />}
    </article>
  );
}
