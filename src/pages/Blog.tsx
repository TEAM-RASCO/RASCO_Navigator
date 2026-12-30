// Blogs (owner request 2026-12-20): a team blog for administrators and a personal blog for each founder.
// Deliberately plain, like the personal web logs of the 2000s: white page, black text, blue underlined links,
// one column of full posts with a sidebar (writer, search, archive by month, tags, other blogs). Every post stays
// in the archive; nothing is ever summarised away.
import { useFeature } from '../services/features';
import { Reactions } from '../ui/Reactions';
import { Fragment, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { usePrefs } from '../app/prefs';
import { Link, queryOf, useRouter } from '../app/router';
import { authorById } from '../content';
import { intlTag, type MessageKey } from '../i18n';
import { archiveOf, BLOG_OWNER, excerpt, filterPosts, neighbours, ownerName, paginate, readingMinutes, tagsOf, useBlogData, type BlogData, type BlogInfo, type BlogPost } from '../services/blog';
import { parseBlog, type BlogBlock, type Inline } from '../services/blogMarkdown';
import { useTitle } from '../ui/common';
import { Avatar, ProfilePicture, Writer } from './Info';

const viewerTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return 'Asia/Tokyo'; } };

function useFmt() {
  const { prefs } = usePrefs();
  const tag = intlTag(prefs.locale);
  return {
    day: (iso: string) => new Intl.DateTimeFormat(tag, { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' }).format(new Date(iso)),
    time: (iso: string) => new Intl.DateTimeFormat(tag, { hour: '2-digit', minute: '2-digit' }).format(new Date(iso)),
    short: (iso: string) => new Intl.DateTimeFormat(tag, { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso)),
    month: (key: string) => new Intl.DateTimeFormat(tag, { year: 'numeric', month: 'long' }).format(new Date(`${key}-01T12:00:00`)),
  };
}
const blogTitle = (b: BlogInfo, locale: string) => (locale !== 'ja' && b.title_en ? b.title_en : b.title);
const blogDesc = (b: BlogInfo, locale: string) => (locale !== 'ja' && b.description_en ? b.description_en : b.description) ?? '';
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? ''));

// ------------------------------------------------------------------ rendering of a post body
function Inl({ c }: { c: Inline[] }) {
  return <>{c.map((x, i) => {
    switch (x.t) {
      case 'text': return <Fragment key={i}>{x.v}</Fragment>;
      case 'br': return <br key={i} />;
      case 'b': return <strong key={i}><Inl c={x.c} /></strong>;
      case 'i': return <em key={i}><Inl c={x.c} /></em>;
      case 's': return <del key={i}><Inl c={x.c} /></del>;
      case 'code': return <code key={i}>{x.v}</code>;
      case 'a': return x.href.startsWith('/') ? <Link key={i} to={x.href}><Inl c={x.c} /></Link> : <a key={i} href={x.href} target="_blank" rel="noopener noreferrer nofollow"><Inl c={x.c} /></a>;
    }
  })}</>;
}
function Blocks({ b }: { b: BlogBlock[] }) {
  return <>{b.map((x, i) => {
    switch (x.t) {
      case 'h1': return <h3 key={i} className="bl-h1"><Inl c={x.c} /></h3>;
      case 'h2': return <h4 key={i}><Inl c={x.c} /></h4>;
      case 'h3': return <h5 key={i}><Inl c={x.c} /></h5>;
      case 'p': return <p key={i}><Inl c={x.c} /></p>;
      case 'quote': return <blockquote key={i}><Blocks b={x.c} /></blockquote>;
      case 'ul': return <ul key={i}>{x.items.map((it, j) => <li key={j}><Inl c={it} /></li>)}</ul>;
      case 'ol': return <ol key={i}>{x.items.map((it, j) => <li key={j}><Inl c={it} /></li>)}</ol>;
      case 'pre': return <pre key={i}><code>{x.v}</code></pre>;
      case 'hr': return <hr key={i} />;
      case 'img': return <p key={i} className="bl-img"><img src={x.src} alt={x.alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" /></p>;
    }
  })}</>;
}
export function BlogBody({ md }: { md: string }) {
  const blocks = useMemo(() => parseBlog(md), [md]);
  return <div className="bl-body" dir="auto"><Blocks b={blocks} /></div>;
}

// ------------------------------------------------------------------ one post (list entry or permalink page)
function PostEntry({ p, blog, full = true, headingLevel = 3 }: { p: BlogPost; blog: BlogInfo; full?: boolean; headingLevel?: 2 | 3 }) {
  const { t } = usePrefs();
  const f = useFmt();
  const H = headingLevel === 2 ? 'h2' : 'h3';
  const href = `/blog/${blog.id}/${p.slug}`;
  const edited = new Date(p.updated_at).getTime() - new Date(p.published_at).getTime() > 60_000;
  return (
    <article className="bl-post" aria-labelledby={`bp-${p.id}`}>
      <H id={`bp-${p.id}`} className="bl-post-title"><Link to={href}>{p.title}</Link></H>
      <p className="bl-meta"><time dateTime={p.published_at}>{f.day(p.published_at)} {f.time(p.published_at)}</time>
        {' · '}{fill(t('blog.minRead'), { n: readingMinutes(p.body_md) })}
        {p.mood && <> · {t('blog.mood')}：{p.mood}</>}</p>
      {full ? <BlogBody md={p.body_md} /> : <p className="bl-excerpt">{excerpt(p.body_md, 220)} <Link to={href}>{t('blog.readMore')} »</Link></p>}
      <p className="bl-foot">
        {t('blog.postedBy')}: <Writer authorId={p.author_snapshot?.author_id} name={p.author_snapshot?.display_name ?? 'TEAM RASCO'} avatar={p.author_snapshot?.avatar_path} size={24} />
        {!!p.tags?.length && <> | {t('blog.tags')}: {p.tags.map((tg, i) => <Fragment key={tg}>{i ? ', ' : ''}<Link to={`/blog/${blog.id}?tag=${encodeURIComponent(tg)}`}>{tg}</Link></Fragment>)}</>}
        {' | '}<Link to={href}>{t('blog.permalink')}</Link>
        {edited && <> | {t('blog.updated')}: <time dateTime={p.updated_at}>{f.short(p.updated_at)}</time></>}
      </p>
    </article>
  );
}

function OwnerPicture({ blog, size }: { blog: BlogInfo; size: number }) {
  const owner = authorById(BLOG_OWNER[blog.id] ?? '');
  if (blog.owner?.avatar_path && blog.owner.display_name) return <ProfilePicture path={blog.owner.avatar_path} name={blog.owner.display_name} size={size} />;
  return owner ? <Avatar a={owner} size={size} /> : null;
}

// ------------------------------------------------------------------ layout shared by every blog page
function Frame({ data, blog, posts, children }: { data: BlogData; blog: BlogInfo; posts: BlogPost[]; children: ReactNode }) {
  const { t, prefs } = usePrefs();
  const { navigate } = useRouter();
  const f = useFmt();
  const owner = authorById(BLOG_OWNER[blog.id] ?? '');
  const blogFeature = useFeature('blog');
  const arc = useMemo(() => archiveOf(posts, viewerTz()), [posts]);
  const tags = useMemo(() => tagsOf(posts).slice(0, 40), [posts]);
  const [q, setQ] = useState('');
  const search = (e: FormEvent) => { e.preventDefault(); navigate(`/blog/${blog.id}?q=${encodeURIComponent(q.trim())}`); };
  const first = posts.length ? posts[posts.length - 1].published_at : null;
  return (
    <div className="blog-classic" lang={prefs.locale}>
      <header className="bl-header">
        <p className="bl-kicker">{t(`blog.kind.${blog.kind}` as MessageKey)} · TEAM RASCO</p>
        <h1><Link to={`/blog/${blog.id}`}>{blogTitle(blog, prefs.locale)}</Link></h1>
        <p className="bl-desc">{blogDesc(blog, prefs.locale)}</p>
        <nav className="bl-nav" aria-label={blogTitle(blog, prefs.locale)}>
          <Link to={`/blog/${blog.id}`}>{t('blog.home')}</Link> | <Link to={`/blog/${blog.id}/archive`}>{t('blog.archiveAll')}</Link> | <Link to="/blog">{t('blog.allBlogs')}</Link>
          {owner && <> | <Link to={`/authors/${owner.id}`}>{t('blog.profile')}</Link></>}
        </nav>
      </header>
      {data.fromCache && <p className="bl-note" role="status">{t('blog.cached')}</p>}
      <div className="bl-cols">
        <main className="bl-main">{!blogFeature.enabled && <p role="alert" className="bl-stopped">{t('feature.stopped')}{blogFeature.reason ? `（${blogFeature.reason}）` : ''}</p>}{children}</main>
        <aside className="bl-side" aria-label={t('blog.about')}>
          {owner && (
            <section>
              <h2>{t('blog.writer')}</h2>
              <p className="bl-writer"><OwnerPicture blog={blog} size={64} /><span><Link to={`/authors/${owner.id}`}><strong dir="auto">{ownerName(blog, owner.displayName)}</strong></Link><br /><small>{prefs.locale === 'ja' ? owner.role.ja : owner.role.en ?? owner.role.ja}</small></span></p>
            </section>
          )}
          <section>
            <h2>{t('blog.about')}</h2>
            <p>{blogDesc(blog, prefs.locale)}</p>
            <p><small>{fill(t('blog.total'), { n: posts.length })}{first && <> · {fill(t('blog.since'), { d: f.short(first) })}</>}</small></p>
          </section>
          <section>
            <h2><label htmlFor="bl-q">{t('blog.search')}</label></h2>
            <form onSubmit={search} role="search" className="bl-search"><input id="bl-q" value={q} onChange={(e) => setQ(e.target.value)} maxLength={80} /><button type="submit">{t('blog.searchGo')}</button></form>
          </section>
          <section>
            <h2>{t('blog.archive')}</h2>
            {arc.length === 0 ? <p><small>—</small></p> : (
              <ul className="bl-arc">{arc.map((y) => (
                <li key={y.year}><details open={y.year === arc[0].year}><summary>{y.year}（{y.total}）</summary>
                  <ul>{y.months.map((m) => <li key={m.month}><Link to={`/blog/${blog.id}?month=${m.month}`}>{f.month(m.month)}</Link>（{m.count}）</li>)}</ul>
                </details></li>
              ))}</ul>
            )}
          </section>
          <section>
            <h2>{t('blog.tags')}</h2>
            {tags.length === 0 ? <p><small>—</small></p> : <p className="bl-tags">{tags.map((x) => <Fragment key={x.tag}><Link to={`/blog/${blog.id}?tag=${encodeURIComponent(x.tag)}`}>{x.tag}</Link>（{x.count}） </Fragment>)}</p>}
          </section>
          <section>
            <h2>{t('blog.otherBlogs')}</h2>
            <ul>{data.blogs.filter((b) => b.id !== blog.id).map((b) => <li key={b.id}><Link to={`/blog/${b.id}`}>{blogTitle(b, prefs.locale)}</Link></li>)}</ul>
          </section>
        </aside>
      </div>
      <footer className="bl-footer"><a href="#top" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0 }); }}>{t('blog.top')}</a> · © TEAM RASCO · <span lang="en">MAKE WORLDS. MOVE PEOPLE.</span></footer>
    </div>
  );
}

function Loading() { const { t } = usePrefs(); return <div className="blog-classic"><p className="bl-note" role="status">{t('blog.loading')}</p></div>; }
function Missing({ msg }: { msg: string }) {
  const { t } = usePrefs();
  return <div className="blog-classic"><p className="bl-note" role="alert">{msg}</p><p><Link to="/blog">{t('blog.allBlogs')}</Link></p></div>;
}

// ------------------------------------------------------------------ pages
export function BlogsPage() {
  const { t, prefs } = usePrefs();
  const f = useFmt();
  useTitle(t('blog.title'));
  const { data } = useBlogData();
  if (!data) return <Loading />;
  const latest = data.posts.slice(0, 15);
  const blogOf = (id: string) => data.blogs.find((b) => b.id === id);
  return (
    <div className="blog-classic">
      <header className="bl-header">
        <p className="bl-kicker">TEAM RASCO</p>
        <h1>{t('blog.title')}</h1>
        <p className="bl-desc">{t('blog.lead')}</p>
      </header>
      {data.fromCache && <p className="bl-note" role="status">{t('blog.cached')}</p>}
      <div className="bl-cols">
        <main className="bl-main">
          <table className="bl-table">
            <tbody>
              {data.blogs.map((b) => {
                const ps = data.posts.filter((p) => p.blog_id === b.id);
                const owner = authorById(BLOG_OWNER[b.id] ?? '');
                return (
                  <tr key={b.id}>
                    <td className="bl-table-av">{owner && <OwnerPicture blog={b} size={44} />}</td>
                    <td>
                      <h2 className="bl-list-title"><Link to={`/blog/${b.id}`}>{blogTitle(b, prefs.locale)}</Link> <small>[{t(`blog.kind.${b.kind}` as MessageKey)}]</small></h2>
                      <p>{blogDesc(b, prefs.locale)}</p>
                      <p><small>{fill(t('blog.total'), { n: ps.length })}{ps[0] && <> · {t('blog.latest')}: <Link to={`/blog/${b.id}/${ps[0].slug}`}>{ps[0].title}</Link>（{f.short(ps[0].published_at)}）</>}</small></p>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <h2 className="bl-section">{t('blog.latest')}</h2>
          {latest.length === 0 ? <p>{t('blog.noPosts')}</p> : (
            <ul className="bl-index">{latest.map((p) => { const b = blogOf(p.blog_id); return b && (
              <li key={p.id}><time dateTime={p.published_at}>{f.short(p.published_at)}</time> <Link to={`/blog/${b.id}/${p.slug}`}>{p.title}</Link> <small>— {blogTitle(b, prefs.locale)}</small></li>
            ); })}</ul>
          )}
        </main>
      </div>
    </div>
  );
}

export function BlogHomePage({ id }: { id: string }) {
  const { t } = usePrefs();
  const { path } = useRouter();
  const f = useFmt();
  const { data } = useBlogData();
  const blog = data?.blogs.find((b) => b.id === id);
  useTitle(blog ? blogTitle(blog, 'ja') : t('blog.title'));
  const posts = useMemo(() => (data ? data.posts.filter((p) => p.blog_id === id) : []), [data, id]);
  const qp = queryOf(path);
  const query = { tag: qp.get('tag'), month: qp.get('month'), q: qp.get('q'), page: Number(qp.get('page') ?? 1) };
  const filtered = useMemo(() => filterPosts(posts, query, viewerTz()), [posts, query.tag, query.month, query.q]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return <Loading />;
  if (!blog) return <Missing msg={t('blog.notFound')} />;
  const pg = paginate(filtered, query.page);
  const base = (page: number) => { const u = new URLSearchParams(); if (query.tag) u.set('tag', query.tag); if (query.month) u.set('month', query.month); if (query.q) u.set('q', query.q); if (page > 1) u.set('page', String(page)); const s = u.toString(); return `/blog/${id}${s ? `?${s}` : ''}`; };
  const filterLabel = query.tag ? fill(t('blog.filterTag'), { v: query.tag }) : query.month ? fill(t('blog.filterMonth'), { v: /^\d{4}-\d{2}$/.test(query.month) ? f.month(query.month) : query.month }) : query.q ? fill(t('blog.filterQ'), { v: query.q }) : null;
  return (
    <Frame data={data} blog={blog} posts={posts}>
      {filterLabel && <p className="bl-filter"><strong>{filterLabel}</strong>（{filtered.length}） — <Link to={`/blog/${id}`}>{t('blog.clear')}</Link></p>}
      {pg.items.length === 0 ? <p>{t('blog.noPosts')}</p> : pg.items.map((p) => <PostEntry key={p.id} p={p} blog={blog} />)}
      {pg.pages > 1 && (
        <p className="bl-pager">
          {pg.page > 1 ? <Link to={base(pg.page - 1)}>{t('blog.newer')}</Link> : <span>{t('blog.newer')}</span>}
          {' | '}{fill(t('blog.page'), { p: pg.page, n: pg.pages })}{' | '}
          {pg.page < pg.pages ? <Link to={base(pg.page + 1)}>{t('blog.older')}</Link> : <span>{t('blog.older')}</span>}
        </p>
      )}
    </Frame>
  );
}

export function BlogPostPage({ id, slug }: { id: string; slug: string }) {
  const { t } = usePrefs();
  const { data } = useBlogData();
  const blog = data?.blogs.find((b) => b.id === id);
  const posts = useMemo(() => (data ? data.posts.filter((p) => p.blog_id === id) : []), [data, id]);
  const post = posts.find((p) => p.slug === slug);
  useTitle(post ? post.title : t('blog.title'));
  const [copied, setCopied] = useState(false);
  if (!data) return <Loading />;
  if (!blog) return <Missing msg={t('blog.notFound')} />;
  if (!post) return <Frame data={data} blog={blog} posts={posts}><p role="alert">{t('blog.postNotFound')}</p></Frame>;
  const nb = neighbours(posts, post.id);
  const copy = () => { void navigator.clipboard?.writeText(window.location.href).then(() => setCopied(true)); };
  return (
    <Frame data={data} blog={blog} posts={posts}>
      <PostEntry p={post} blog={blog} headingLevel={2} />
      <Reactions kind="blog" id={post.id} path={`/blog/${id}/${post.slug}`} classic />
      <p className="bl-share"><button type="button" onClick={copy}>{copied ? t('blog.copied') : t('blog.copyLink')}</button></p>
      <p className="bl-pager">
        {nb.newer ? <Link to={`/blog/${id}/${nb.newer.slug}`}>{t('blog.newerPost')}：{nb.newer.title}</Link> : <span>{t('blog.newerPost')}</span>}
        {' | '}<Link to={`/blog/${id}`}>{t('blog.home')}</Link>{' | '}
        {nb.older ? <Link to={`/blog/${id}/${nb.older.slug}`}>{t('blog.olderPost')}：{nb.older.title}</Link> : <span>{t('blog.olderPost')}</span>}
      </p>
    </Frame>
  );
}

/** the complete record: every post of the blog, by year and month */
export function BlogArchivePage({ id }: { id: string }) {
  const { t } = usePrefs();
  const f = useFmt();
  const { data } = useBlogData();
  const blog = data?.blogs.find((b) => b.id === id);
  useTitle(blog ? `${blogTitle(blog, 'ja')} — ${t('blog.archiveAll')}` : t('blog.title'));
  const posts = useMemo(() => (data ? data.posts.filter((p) => p.blog_id === id) : []), [data, id]);
  const arc = useMemo(() => archiveOf(posts, viewerTz()), [posts]);
  if (!data) return <Loading />;
  if (!blog) return <Missing msg={t('blog.notFound')} />;
  return (
    <Frame data={data} blog={blog} posts={posts}>
      <h2 className="bl-section">{t('blog.archiveAll')}（{posts.length}）</h2>
      {arc.length === 0 ? <p>{t('blog.noPosts')}</p> : arc.map((y) => (
        <section key={y.year} className="bl-arc-year">
          <h3>{y.year}</h3>
          {y.months.map((m) => (
            <Fragment key={m.month}>
              <h4><Link to={`/blog/${id}?month=${m.month}`}>{f.month(m.month)}</Link>（{m.count}）</h4>
              <ul className="bl-index">{filterPosts(posts, { month: m.month }, viewerTz()).map((p) => <li key={p.id}><time dateTime={p.published_at}>{f.short(p.published_at)}</time> <Link to={`/blog/${id}/${p.slug}`}>{p.title}</Link>{!!p.tags?.length && <small> [{p.tags.join(', ')}]</small>}</li>)}</ul>
            </Fragment>
          ))}
        </section>
      ))}
    </Frame>
  );
}
