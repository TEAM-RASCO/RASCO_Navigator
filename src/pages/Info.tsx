import { Fragment, useMemo, useState } from 'react';
import { usePrefs } from '../app/prefs';
import { Link } from '../app/router';
import { authorById, authors, catalog, changelog, newsSorted } from '../content';
import type { Author } from '../content/schema';
import { BUILD_VERSION } from '../config/version';
import { formatDate, intlTag, pickText, type MessageKey } from '../i18n';
import { LText, Notice, PageHeader, Panel, StatusBadge, useTitle } from '../ui/common';
import { NotFoundPage } from './NotFound';
import { fileUrl } from '../services/files';
import { matchProfile, profilePageId, useAuthorView, useLiveProfiles, viewOf, authorFromProfile, type LiveProfile } from '../services/profiles';
import { pair, useEntries, type ArchiveType, type Entry } from '../services/entries';

/** official verification mark per byline kind (Q12) */
export function VerifiedMark({ a }: { a: Author }) {
  const { t } = usePrefs();
  if (!a.verified) return null;
  return <span className={`verified verified-${a.kind}`} title={t('author.verified')} aria-label={t('author.verified')}>✔</span>;
}

export function AuthorName({ id }: { id: string }) {
  const v = useAuthorView(id);
  if (!v) return null;
  return <Link to={`/authors/${v.a.id}`} className="author-name"><span dir="auto">{v.name}</span><VerifiedMark a={v.a} /></Link>;
}

const kindKey = (k: Author['kind']): MessageKey => (k === 'organization' ? 'author.org' : k === 'department' ? 'author.dept' : 'author.person');
export const authorGroup = (a: Author): 'founder' | 'staff' | 'org' | 'former' => (a.former ? 'former' : a.group ?? (a.kind === 'person' ? 'staff' : 'org'));
const GROUPS = [['founder', 'authors.group.founders'], ['staff', 'authors.group.staff'], ['org', 'authors.group.orgs'], ['former', 'authors.group.former']] as const;
const REPO_HISTORY = 'https://github.com/TEAM-RASCO/RASCO_Navigator/commits/main/src/content/authors.json';

const initialsOf = (name: string) => name.replace(/^TEAM\s+/i, '').slice(0, 2).toUpperCase();
/** Picture of a person: the one from the own profile, or a monogram (typography only, never an invented picture). */
export function ProfilePicture({ path, name, size = 56, label }: { path?: string | null; name: string; size?: number; label?: string }) {
  const [broken, setBroken] = useState<string | null>(null);
  const url = fileUrl(path);
  if (url && broken !== url) return <img className="author-avatar" src={url} alt={label ?? ''} width={size} height={size} loading="lazy" decoding="async" onError={() => setBroken(url)} />;
  return <span className="author-avatar author-monogram" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden="true">{initialsOf(name)}</span>;
}
/** Avatar of an author page: own profile picture first, then the approved image of authors.json, then the monogram. */
export function Avatar({ a, size = 56, labelled = false }: { a: Author; size?: number; labelled?: boolean }) {
  const { prefs, t } = usePrefs();
  const { list } = useLiveProfiles();
  const v = viewOf(a, list);
  if (!v.live?.avatar_path && a.avatar) return <img className="author-avatar" src={a.avatar.src} alt={pickText(prefs.locale, a.avatar.alt).text} width={size} height={size} loading="lazy" decoding="async" />;
  return <ProfilePicture path={v.live?.avatar_path ?? (a.id.startsWith('rasco-') ? list.find((p) => p.staff_code?.toLowerCase() === a.id)?.avatar_path : null)} name={v.name} size={size} label={labelled ? t('author.pictureOf').replace('{name}', v.name) : undefined} />;
}
function Cover({ a, live }: { a: Author; live?: LiveProfile | null }) {
  const { prefs } = usePrefs();
  const [broken, setBroken] = useState(false);
  const own = fileUrl(live?.cover_path);
  if (own && !broken) return <img className="author-cover author-cover-img" src={own} alt="" decoding="async" onError={() => setBroken(true)} />;
  if (a.cover) return <img className="author-cover author-cover-img" src={a.cover.src} alt={pickText(prefs.locale, a.cover.alt).text} width={a.cover.width} height={a.cover.height} decoding="async" />;
  return <div className="author-cover" aria-hidden="true" />; // Q152: follows the viewer's theme
}
/** Writer of a post or article: picture, current name and link to the author page. */
export function Writer({ authorId, name, title, avatar, size = 28 }: { authorId?: string | null; name: string; title?: string | null; avatar?: string | null; size?: number }) {
  const { list } = useLiveProfiles();
  const p = authorId ? list.find((x) => x.author_id === authorId) : undefined;
  const page = p ? profilePageId(p) : null;
  return (
    <span className="writer">
      <ProfilePicture path={avatar ?? p?.avatar_path} name={name} size={size} />
      <span dir="auto">{page ? <Link to={`/authors/${page}`}>{name}</Link> : name}{title ? <span className="writer-title">（{title}）</span> : null}</span>
    </span>
  );
}
/** YYYY-MM or YYYY-MM-DD in the viewer's language */
function PDate({ d }: { d: string }) {
  const { prefs } = usePrefs();
  const text = d.length === 7 ? new Intl.DateTimeFormat(intlTag(prefs.locale), { year: 'numeric', month: 'long' }).format(new Date(`${d}-01T00:00:00`)) : formatDate(prefs.locale, d);
  return <time dateTime={d}>{text}</time>;
}

export function AuthorsPage() {
  const { t } = usePrefs();
  useTitle(t('authors.title'));
  const { list: live } = useLiveProfiles();
  // staff known only from their own profile (no entry in authors.json yet)
  const known = new Set(authors.authors.map((a) => matchProfile(live, a)).filter(Boolean));
  const extra = live.filter((p) => !known.has(p) && p.staff_code && !authors.authors.some((a) => a.kind === 'person' && a.id === profilePageId(p))).map((p) => ({ a: authorFromProfile(p), name: p.display_name, live: p }));
  return (
    <div className="page">
      <PageHeader title={t('authors.title')} lead={t('authors.lead')} />
      {GROUPS.map(([g, label]) => {
        const list = [...authors.authors.filter((a) => authorGroup(a) === g).map((a) => viewOf(a, live)), ...(g === 'staff' ? extra : [])];
        if (!list.length) return null;
        return (
          <section key={g} className="author-group" aria-labelledby={`ag-${g}`}>
            <h2 id={`ag-${g}`}>{t(label)}</h2>
            <ul className="author-grid">
              {list.map(({ a, live: own }) => (
                <li key={a.id} className="panel author-card" data-kind={a.kind}>
                  <Cover a={a} live={own} />
                  <div className="panel-body">
                    <div className="author-card-head"><Avatar a={a} size={52} /><div>
                      <h3><AuthorName id={a.id} /></h3>
                      <p className="muted small">{t(kindKey(a.kind))} · {own?.title_label ? <span dir="auto">{own.title_label}</span> : <LText value={a.role} />}</p>
                    </div></div>
                    {own?.bio ? <p dir="auto" className="prewrap author-card-bio">{own.bio}</p> : a.tagline ? <LText as="p" className="author-tagline" value={a.tagline} /> : a.bio.ja ? <LText as="p" value={a.bio} /> : null}
                    {a.blog && <p className="small"><Link to={`/blog/${a.blog}`}>{t('author.openBlog')} →</Link></p>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** Author detail page (Q11/Q150–Q158, Q010): cover, avatar, facts, role history, members, works, links, articles, blog, edit history. */
export function AuthorPage({ id }: { id: string }) {
  const { t, prefs } = usePrefs();
  const { loaded } = useLiveProfiles();
  const view = useAuthorView(id);
  const a = view?.a; const live = view?.live ?? null; const name = view?.name ?? '';
  useTitle(a ? name : loaded ? t('author.notFound') : null);
  const articles = useMemo(() => newsSorted().filter((n) => n.authorIds?.includes(id)).sort((x, y) => y.date.localeCompare(x.date)), [id]);
  if (!a) return loaded ? <NotFoundPage message={t('author.notFound')} /> : <p className="loading" role="status">…</p>;
  const deps = (a.departments ?? []).map(authorById).filter((x): x is Author => !!x);
  const members = a.kind === 'department' ? authors.authors.filter((m) => m.departments?.includes(a.id)) : [];
  const links = [...(a.links ?? []), ...(live?.links ?? []).filter((l) => /^https:\/\//.test(l.url)).map((l) => ({ label: l.label, href: l.url, kind: l.kind === 'sns' ? 'sns' as const : 'site' as const }))];
  const linkGroups = (['sns', 'site', 'contact'] as const).map((k) => [k, links.filter((l) => (l.kind ?? 'site') === k)] as const).filter(([, l]) => l.length);
  const langName = (code: string) => { try { return new Intl.DisplayNames([intlTag(prefs.locale)], { type: 'language' }).of(code) ?? code; } catch { return code; } };
  return (
    <div className="page author-page" data-kind={a.kind}>
      <p className="crumb"><Link to="/authors">← {t('authors.title')}</Link></p>
      <header className="author-hero">
        <Cover a={a} live={live} />
        <div className="author-hero-row">
          <Avatar a={a} size={96} labelled />
          <div>
            <h1><span dir="auto">{name}</span><VerifiedMark a={a} /></h1>
            <p className="author-hero-role">{t(kindKey(a.kind))} · <LText value={a.role} />{live?.title_label && live.title_label !== a.role.ja && live.title_label !== a.role.en ? <> · <span dir="auto">{live.title_label}</span></> : null}</p>
            {a.tagline && <LText as="p" className="author-tagline" value={a.tagline} />}
          </div>
        </div>
      </header>
      {a.former && <Notice>{t('author.formerNote')}</Notice>}
      <div className="grid-2 author-cols">
        <Panel title={t('author.about')} id="au-about">
          {live?.bio ? <p dir="auto" className="prewrap">{live.bio}</p> : a.bio.ja ? <LText as="p" value={a.bio} /> : <p className="muted">{t('author.unset')}</p>}
          {live?.team && <p className="muted small" dir="auto">{live.team}</p>}
          {live?.profile_url && <p className="small"><a href={live.profile_url} target="_blank" rel="noopener noreferrer me">{live.profile_url.replace(/^https:\/\//, '')}</a></p>}
          {live?.bio && <p className="muted small">{t('author.selfUpdated')}</p>}
        </Panel>
        <Panel title={t('author.facts')} id="au-facts">
          <dl className="facts">
            <dt>{t('author.kind')}</dt><dd>{t(kindKey(a.kind))}</dd>
            <dt>{t('author.role')}</dt><dd><LText value={a.role} /></dd>
            {!!deps.length && <><dt>{t('author.departments')}</dt><dd>{deps.map((d, i) => <span key={d.id}>{i ? '、' : ''}<Link to={`/authors/${d.id}`}>{d.displayName}</Link></span>)}</dd></>}
            <dt>{t('author.since')}</dt><dd>{a.since ? <PDate d={a.since} /> : <span className="muted">{t('author.unset')}</span>}</dd>
            {a.former && a.formerSince && <><dt>{t('author.formerSince')}</dt><dd><PDate d={a.formerSince} /></dd></>}
            {a.location && <><dt>{t('author.location')}</dt><dd><LText value={a.location} /></dd></>}
            {!!(a.languages?.length || live?.languages?.length) && <><dt>{t('author.languages')}</dt><dd>{(a.languages?.length ? a.languages : live!.languages).map(langName).join(' / ')}</dd></>}
            {!!a.specialties?.length && <><dt>{t('author.specialties')}</dt><dd>{a.specialties.map((x, i) => <span key={i}>{i ? '、' : ''}<LText value={x} /></span>)}</dd></>}
            {!!a.gameIds?.length && <><dt>{t('author.games')}</dt><dd>{a.gameIds.map((g) => catalog.games.find((x) => x.id === g)).filter(Boolean).map((g, i) => <span key={g!.id}>{i ? '、' : ''}<Link to={`/games/${g!.id}`}>{g!.name}</Link></span>)}</dd></>}
            {a.blog && <><dt>{t('author.blog')}</dt><dd><Link to={`/blog/${a.blog}`}>{t('author.openBlog')}</Link></dd></>}
          </dl>
        </Panel>
      </div>
      {!!a.roleHistory?.length && (
        <Panel title={t('author.roleHistory')} id="au-roles">
          <ol className="timeline">
            {a.roleHistory.map((r, i) => (
              <li key={i}><span className="timeline-when">{r.from ? <PDate d={r.from} /> : '—'} 〜 {r.to ? <PDate d={r.to} /> : t('author.present')}</span> <strong><LText value={r.role} /></strong>{r.note && <> — <LText value={r.note} /></>}</li>
            ))}
          </ol>
        </Panel>
      )}
      {a.kind === 'department' && (
        <Panel title={t('author.members')} id="au-members">
          {a.showMembers ? (members.length ? <ul className="member-list">{members.map((m) => <li key={m.id}><Avatar a={m} size={32} /> <AuthorName id={m.id} /> <span className="muted small"><LText value={m.role} /></span></li>)}</ul> : <Notice tone="empty">—</Notice>) : <p className="muted">{t('author.membersHidden')}</p>}
        </Panel>
      )}
      {!!linkGroups.length && (
        <Panel title={t('author.links')} id="au-links">
          <dl className="facts">{linkGroups.map(([k, l]) => <Fragment key={k}><dt>{t(k === 'sns' ? 'author.sns' : k === 'contact' ? 'author.contact' : 'author.site')}</dt><dd>{l.map((x, i) => <span key={x.href}>{i ? ' · ' : ''}<a href={x.href} rel="noopener noreferrer me" target={x.href.startsWith('mailto:') ? undefined : '_blank'}>{x.label}</a></span>)}</dd></Fragment>)}</dl>
        </Panel>
      )}
      <Panel title={t('author.articles')} id="au-articles">
        {articles.length === 0 ? <Notice tone="empty">{t('author.noArticles')}</Notice> : (
          <ul className="news-list">{articles.map((n) => <li key={n.id}><Link to={`/news/${n.id}`}><time dateTime={n.date}>{formatDate(prefs.locale, n.date)}</time> <LText value={n.title} /></Link></li>)}</ul>
        )}
      </Panel>
      {(!!a.nameHistory?.length || !!a.profileHistory?.length) && (
        <Panel title={t('author.profileHistory')} id="au-history">
          {!!a.nameHistory?.length && <><h3 className="small">{t('author.nameHistory')}</h3><ul>{a.nameHistory.map((n) => <li key={n.name + n.until}>{n.name}（〜<PDate d={n.until} />）</li>)}</ul></>}
          {!!a.profileHistory?.length && <ul className="news-list">{a.profileHistory.map((h, i) => <li key={i}><PDate d={h.date} /> <LText value={h.summary} /></li>)}</ul>}
          <p className="small"><a href={REPO_HISTORY} target="_blank" rel="noopener noreferrer">{t('author.gitHistory')}</a></p>
        </Panel>
      )}
    </div>
  );
}

/** days between today (local) and an ISO date, never negative-zero */
export function daysUntil(iso: string, now = new Date()): number {
  const d = new Date(`${iso}T00:00:00`); const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((d.getTime() - t0.getTime()) / 86400000);
}

/** Release calendar (Q123/Q124/Q125): month grid + list, confirmed dates only, countdown, no external calendar export. */
export function CalendarPage() {
  const { t, prefs } = usePrefs();
  const [mode, setMode] = useState<'month' | 'list'>('month');
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const dated = catalog.games.filter((g) => g.releaseDate).sort((a, b) => a.releaseDate!.localeCompare(b.releaseDate!));
  const undated = catalog.games.filter((g) => !g.releaseDate && g.status !== 'released' && g.status !== 'halted');
  const first = new Date(ym.y, ym.m, 1); const days = new Date(ym.y, ym.m + 1, 0).getDate(); const lead = first.getDay();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const iso = (d: number) => `${ym.y}-${String(ym.m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const wd = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(intlTag(prefs.locale), { weekday: 'short' }).format(new Date(2026, 10, 1 + i)));
  return (
    <div className="page">
      <PageHeader title={t('calendar.title')} />
      <div className="seg" role="group">
        <button type="button" className="btn-mini" aria-pressed={mode === 'month'} onClick={() => setMode('month')}>{t('calendar.month')}</button>
        <button type="button" className="btn-mini" aria-pressed={mode === 'list'} onClick={() => setMode('list')}>{t('calendar.list')}</button>
      </div>
      {dated.length === 0 && <Notice>{t('calendar.none')}</Notice>}
      {mode === 'month' ? (
        <Panel title={new Intl.DateTimeFormat(intlTag(prefs.locale), { year: 'numeric', month: 'long' }).format(first)} id="cal-month">
          <div className="cal-nav">
            <button type="button" className="btn-mini" onClick={() => setYm(({ y, m }) => (m === 0 ? { y: y - 1, m: 11 } : { y, m: m - 1 }))}>{t('calendar.prev')}</button>
            <button type="button" className="btn-mini" onClick={() => setYm({ y: now.getFullYear(), m: now.getMonth() })}>{t('calendar.today')}</button>
            <button type="button" className="btn-mini" onClick={() => setYm(({ y, m }) => (m === 11 ? { y: y + 1, m: 0 } : { y, m: m + 1 }))}>{t('calendar.next')}</button>
          </div>
          <table className="cal-grid">
            <thead><tr>{wd.map((d) => <th key={d} scope="col">{d}</th>)}</tr></thead>
            <tbody>{Array.from({ length: Math.ceil(cells.length / 7) }, (_, r) => (
              <tr key={r}>{cells.slice(r * 7, r * 7 + 7).map((d, i) => {
                const games = d ? dated.filter((g) => g.releaseDate === iso(d)) : [];
                return <td key={i} className={d && iso(d) === `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}` ? 'today' : ''}>
                  {d && <span className="cal-day">{d}</span>}{games.map((g) => <Link key={g.id} to={`/games/${g.id}`} className="cal-event">{g.name}</Link>)}
                </td>;
              })}</tr>
            ))}</tbody>
          </table>
        </Panel>
      ) : (
        <Panel title={t('calendar.list')} id="cal-list">
          <ul className="news-list">
            {dated.map((g) => { const n = daysUntil(g.releaseDate!); return <li key={g.id}><Link to={`/games/${g.id}`}><time dateTime={g.releaseDate!}>{formatDate(prefs.locale, g.releaseDate!)}</time> {g.name}</Link>{n >= 0 && <span className="badge"> {t('calendar.countdown')} {n} {t('calendar.days')}</span>}</li>; })}
            {undated.map((g) => <li key={g.id}><Link to={`/games/${g.id}`}>{g.name}</Link> <span className="muted small">— {t('calendar.undated')}</span></li>)}
          </ul>
        </Panel>
      )}
    </div>
  );
}

/** median of three same-origin HEAD round trips (labelled as reference, not game-server latency) */
async function measureSite(): Promise<number | null> {
  const out: number[] = [];
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    try { await fetch(`${location.origin}${location.pathname}?ping=${Date.now()}`, { method: 'HEAD', cache: 'no-store' }); out.push(performance.now() - t0); } catch { return null; }
  }
  return out.sort((a, b) => a - b)[1];
}

const SERVICE_STATES = ['operational', 'degraded', 'maintenance', 'down', 'closed'];
/** state of a service as entered by the staff; there is no automatic source, and the page says so */
export function ServiceBadge({ state }: { state: string }) {
  const { t } = usePrefs();
  return SERVICE_STATES.includes(state) ? <span className={`badge svc svc-${state}`}>{t(`network.state.${state}` as MessageKey)}</span> : null;
}
function When({ iso }: { iso: string }) {
  const { prefs } = usePrefs();
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : <time dateTime={d.toISOString()}>{new Intl.DateTimeFormat(intlTag(prefs.locale), { dateStyle: 'medium', timeStyle: 'short' }).format(d)}</time>;
}
export const openIncidents = (list: Entry[]) => list.filter((e) => e.data.state !== 'resolved');
/** newest first */
export const incidentsSorted = (list: Entry[]) => [...list].sort((a, b) => (b.data.started ?? '').localeCompare(a.data.started ?? ''));

/** unresolved incidents, shown on the home page (nothing when there are none) */
export function IncidentNotice() {
  const { t } = usePrefs();
  const open = openIncidents(useEntries('incident'));
  if (!open.length) return null;
  return <Notice tone="warn"><strong>{t('network.incidentNow')}</strong> {incidentsSorted(open).map((e, i) => <Fragment key={e.id}>{i ? ' / ' : ''}<LText value={pair(e.data, 'title')} /></Fragment>)} — <Link to="/network">{t('network.details')}</Link></Notice>;
}

/** Network status (Q131–Q134): states and incidents entered by the staff. No game-server API is connected, so player
 * numbers are never shown as if they were known. */
export function NetworkPage() {
  const { t } = usePrefs();
  const [ms, setMs] = useState<number | null | 'busy' | 'idle'>('idle');
  const states = useEntries('status');
  const incidents = incidentsSorted(useEntries('incident'));
  const of = (id: string) => states.find((e) => e.id === id);
  const targetName = (id: string | undefined) => (!id ? null : id === 'site' ? t('site.name') : catalog.games.find((g) => g.id === id)?.name ?? id);
  const rows = [{ id: 'site', name: t('site.name') }, ...catalog.games.filter((g) => g.status !== 'halted' && g.status !== 'cancelled').map((g) => ({ id: g.id, name: g.name }))];
  return (
    <div className="page">
      <PageHeader title={t('network.title')} />
      <Panel title={t('network.servers')} id="net-servers">
        <table className="data-table">
          <thead><tr><th scope="col">{t('network.service')}</th><th scope="col">{t('network.servers')}</th><th scope="col">{t('network.players')}</th></tr></thead>
          <tbody>{rows.map((r) => { const e = of(r.id); return (
            <tr key={r.id} data-service={r.id}><th scope="row">{r.name}</th>
              <td>{e ? <><ServiceBadge state={e.data.state ?? ''} />{e.data.note && <> <LText value={pair(e.data, 'note')} /></>}<br /><small className="muted">{t('network.updatedBy')} <When iso={e.updated_at} /></small></> : <span className="muted">{t('network.noState')}</span>}</td>
              <td>—</td></tr>
          ); })}</tbody>
        </table>
        <p className="muted small">{t('network.manual')}</p>
      </Panel>
      <Panel title={t('network.latency')} id="net-latency">
        <p className="muted small">{t('network.latencyMethod')}</p>
        <button type="button" className="btn" disabled={ms === 'busy'} onClick={async () => { setMs('busy'); setMs(await measureSite()); }}>{ms === 'busy' ? t('network.measuring') : t('network.measure')}</button>
        {typeof ms === 'number' && <p role="status"><strong dir="ltr">{Math.round(ms)} ms</strong></p>}
        {ms === null && <p role="status">{t('network.failed')}</p>}
      </Panel>
      <Panel title={t('network.incidents')} id="net-incidents">
        {incidents.length === 0 ? <Notice tone="empty">{t('network.noIncidents')}</Notice> : (
          <ol className="incident-list">{incidents.map((e) => (
            <li key={e.id} data-state={e.data.state}>
              <h3><span className={`badge svc svc-${e.data.state === 'resolved' ? 'operational' : 'down'}`}>{t(`network.incident.${e.data.state}` as MessageKey)}</span> <LText value={pair(e.data, 'title')} /></h3>
              <p className="muted small">{targetName(e.data.target) && <>{targetName(e.data.target)} · </>}<When iso={e.data.started ?? ''} />{e.data.resolved && <> → <When iso={e.data.resolved} /></>}</p>
              <LText as="p" className="prewrap" value={pair(e.data, 'body')} />
            </li>
          ))}</ol>
        )}
      </Panel>
    </div>
  );
}

const ARCHIVE_TYPES: ArchiveType[] = ['site', 'document', 'image', 'logo', 'other'];
/** Archive (Q102, Q183–Q189): stopped projects from the catalogue and material registered by the staff, by year and project. */
export function ArchivePage() {
  const { t } = usePrefs();
  const items = useEntries('archive');
  const [project, setProject] = useState(''); const [type, setType] = useState('');
  const stopped = catalog.games.filter((g) => g.status === 'halted' || g.status === 'cancelled');
  const projects = [...new Set(items.map((e) => e.data.project).filter((x): x is string => !!x))].sort();
  const shown = items.filter((e) => (!project || e.data.project === project) && (!type || e.data.type === type));
  const years = [...new Set(shown.map((e) => e.data.year ?? ''))].sort().reverse();
  return (
    <div className="page">
      <PageHeader title={t('archive.title')} lead={t('archive.intro')} />
      <Panel title={t('archive.stopped')} id="ar-stopped">
        <p className="muted small">{t('archive.stoppedNote')}</p>
        {stopped.length === 0 ? <Notice tone="empty">{t('archive.noStopped')}</Notice> : (
          <ul className="archive-stopped">{stopped.map((g) => <li key={g.id}><Link to={`/games/${g.id}`}><strong>{g.name}</strong></Link> <StatusBadge game={g} /><LText as="p" value={g.description} /></li>)}</ul>
        )}
      </Panel>
      <Panel title={t('archive.material')} id="ar-material">
        {items.length > 0 && (
          <div className="row archive-filter">
            <label className="field"><span>{t('archive.project')}</span><select value={project} onChange={(e) => setProject(e.target.value)}><option value="">{t('archive.all')}</option>{projects.map((p) => <option key={p}>{p}</option>)}</select></label>
            <label className="field"><span>{t('archive.type')}</span><select value={type} onChange={(e) => setType(e.target.value)}><option value="">{t('archive.all')}</option>{ARCHIVE_TYPES.map((x) => <option key={x} value={x}>{t(`archive.type.${x}` as MessageKey)}</option>)}</select></label>
          </div>
        )}
        {shown.length === 0 ? <Notice tone="empty">{t('archive.empty')}</Notice> : years.map((y) => (
          <section key={y} className="archive-year"><h3>{y}</h3>
            <ul>{shown.filter((e) => (e.data.year ?? '') === y).map((e) => { const img = fileUrl(e.data.image); const file = fileUrl(e.data.file); return (
              <li key={e.id} id={`a-${e.id}`}>
                {img && <img src={img} alt="" loading="lazy" decoding="async" width={200} />}
                <div><h4><LText value={pair(e.data, 'title')} /></h4>
                  <p className="muted small"><code>{e.id}</code> · {t(`archive.type.${ARCHIVE_TYPES.includes(e.data.type as ArchiveType) ? e.data.type : 'other'}` as MessageKey)}{e.data.project && <> · {e.data.project}</>}{e.data.credit && <> · {e.data.credit}</>}</p>
                  {e.data.text && <LText as="p" className="prewrap" value={pair(e.data, 'text')} />}
                  {file && <p><a className="btn" href={`${file}?download`} rel="noopener noreferrer">{t('archive.download')}</a></p>}</div>
              </li>
            ); })}</ul>
          </section>
        ))}
      </Panel>
      <Panel title={t('archive.oldSite')} id="ar-old"><p>{t('archive.oldSiteNote')}</p></Panel>
    </div>
  );
}

/** Site update history (Q290–Q293): summary only, date-based versions. */
export function UpdatesPage() {
  const { t, prefs } = usePrefs();
  return (
    <div className="page">
      <PageHeader title={t('updates.title')} lead={<>{t('updates.current')}: <span dir="ltr">{BUILD_VERSION}</span></>} />
      <ol className="updates-list">
        {changelog.releases.map((r, i) => (
          <li key={i} className="panel"><div className="panel-body">
            <h2><span dir="ltr">{r.version}</span> <span className={`badge badge-kind-${r.kind}`}>{t(`updates.kind.${r.kind}` as MessageKey)}</span> {r.status === 'unreleased' && <span className="badge badge-provisional">{t('updates.unreleased')}</span>}</h2>
            <p className="muted small"><time dateTime={r.date}>{formatDate(prefs.locale, r.date)}</time></p>
            <p lang={pickText(prefs.locale, r.summary).lang}>{pickText(prefs.locale, r.summary).text}</p>
          </div></li>
        ))}
      </ol>
    </div>
  );
}
