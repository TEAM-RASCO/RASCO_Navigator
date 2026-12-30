import { useEffect, useMemo, useRef, useState } from 'react';
import { usePrefs } from '../app/prefs';
import { Link, queryOf, useRouter } from '../app/router';
import { authors, catalog } from '../content';
import { NEWS_CATEGORIES, type NewsCategory } from '../content/schema';
import type { MessageKey } from '../i18n';
import { useLiveProfiles, viewOf } from '../services/profiles';
import { buildIndex, excerpt, search, suggest, type DocKind, type Sort } from '../services/search';
import { Notice, PageHeader } from '../ui/common';

const KINDS: DocKind[] = ['game', 'news', 'wiki', 'author', 'page'];

/** Site search page (REV.05 Q192–Q199). Query lives in the URL (?q=) so results can be shared; nothing is stored. */
export function SearchPage() {
  const { t, prefs } = usePrefs();
  const { path, navigate } = useRouter();
  const params = queryOf(path);
  const [q, setQ] = useState(params.get('q') ?? '');
  const [kinds, setKinds] = useState<DocKind[]>([]);
  const [category, setCategory] = useState<NewsCategory | ''>('');
  const [author, setAuthor] = useState('');
  const [game, setGame] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sort, setSort] = useState<Sort>('relevance');
  const [focusSug, setFocusSug] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { setQ(params.get('q') ?? ''); }, [path]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { input.current?.focus(); }, []);

  const { list: live } = useLiveProfiles();
  const index = useMemo(() => buildIndex(prefs.locale, undefined, live), [prefs.locale, live]);
  const results = useMemo(() => search(index, q, { kinds, category, author, game, from, to }, sort), [index, q, kinds, category, author, game, from, to, sort]);
  const sugs = useMemo(() => (focusSug ? suggest(index, q) : []), [index, q, focusSug]);

  const submit = (e: React.FormEvent) => { e.preventDefault(); navigate(`/search?q=${encodeURIComponent(q.trim())}`); setFocusSug(false); };
  return (
    <div className="page search-page">
      <PageHeader title={t('search.title')} lead={t('search.shortcut')} />
      <form role="search" className="search-form" onSubmit={submit}>
        <label htmlFor="q" className="sr-only">{t('search.label')}</label>
        <div className="search-box">
          <input id="q" ref={input} type="search" value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setFocusSug(true)} onBlur={() => window.setTimeout(() => setFocusSug(false), 150)}
            placeholder={t('search.placeholder')} autoComplete="off" aria-autocomplete="list" aria-controls={sugs.length ? 'sug' : undefined} maxLength={120} />
          <button type="submit" className="btn btn-primary">{t('nav.search')}</button>
          {sugs.length > 0 && (
            <ul id="sug" className="suggestions" role="listbox" aria-label={t('search.suggestions')}>
              {sugs.map((s) => <li key={`${s.kind}:${s.id}`} role="option" aria-selected="false"><Link to={s.to}>{s.title} <span className="muted small">· {t(`search.kind.${s.kind}` as MessageKey)}</span></Link></li>)}
            </ul>
          )}
        </div>
        <fieldset className="search-filters">
          <legend className="sr-only">{t('search.kind')}</legend>
          {KINDS.map((k) => (
            <label key={k} className="check"><input type="checkbox" checked={kinds.includes(k)} onChange={(e) => setKinds((ks) => (e.target.checked ? [...ks, k] : ks.filter((x) => x !== k)))} /> {t(`search.kind.${k}` as MessageKey)}</label>
          ))}
          <label className="field-inline">{t('search.category')}
            <select value={category} onChange={(e) => setCategory(e.target.value as NewsCategory | '')}><option value="">{t('search.any')}</option>{NEWS_CATEGORIES.map((c) => <option key={c} value={c}>{t(`newscat.${c}` as MessageKey)}</option>)}</select></label>
          <label className="field-inline">{t('search.author')}
            <select value={author} onChange={(e) => setAuthor(e.target.value)}><option value="">{t('search.any')}</option>{authors.authors.map((a) => <option key={a.id} value={a.id}>{viewOf(a, live).name}</option>)}</select></label>
          <label className="field-inline">{t('search.game')}
            <select value={game} onChange={(e) => setGame(e.target.value)}><option value="">{t('search.any')}</option>{catalog.games.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></label>
          <label className="field-inline">{t('search.from')} <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="field-inline">{t('search.to')} <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <label className="field-inline">{t('search.sort')}
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>{(['relevance', 'newest', 'oldest'] as Sort[]).map((s) => <option key={s} value={s}>{t(`search.sort.${s}` as MessageKey)}</option>)}</select></label>
        </fieldset>
        <p className="muted small">{t('search.langNote')}</p>
      </form>
      {!q.trim() ? <Notice>{t('search.hint')}</Notice> : results.length === 0 ? <Notice tone="empty">{t('search.none')}</Notice> : (
        <>
          <p role="status">{results.length} {t('search.results')}</p>
          <ol className="search-results">
            {results.map((r) => (
              <li key={`${r.kind}:${r.id}`}>
                <Link to={r.to} className="search-title">{r.title}</Link> <span className="badge">{t(`search.kind.${r.kind}` as MessageKey)}</span>
                {r.date && <span className="muted small"> · <time dateTime={r.date}>{r.date}</time></span>}
                {r.body && <p className="muted small" dir="auto">{excerpt(r.body, q)}</p>}
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

/** Global Ctrl/Cmd+K → search page (Q199). Ignored while typing in a field unless it is the shortcut itself. */
export function useSearchShortcut(navigate: (to: string) => void) {
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        navigate('/search');
        window.setTimeout(() => document.getElementById('q')?.focus(), 50);
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [navigate]);
}
