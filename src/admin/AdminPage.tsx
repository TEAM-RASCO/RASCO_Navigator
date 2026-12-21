import { GAME_STATUSES, PLAYABLE, STATUS_GROUP, STATUS_GROUPS } from '../content/status';
import { ja } from '../i18n/locales/ja';
// Admin mode (/admin, not linked from the public navigation). Japanese UI for the TEAM RASCO editors.
// Edits news / wiki / game info with block editors and live preview, then saves everything as ONE pull request on
// the team repository with the editor's own GitHub token. Drafts survive reloads (text in localStorage; uploads in
// memory only — the page warns before leaving with unsaved uploads).
import { useEffect, useMemo, useState } from 'react';
import catalogJson from '../content/catalog.json';
import newsJson from '../content/news.json';
import wikiJson from '../content/wiki.json';
import authorsJson from '../content/authors.json';
import { NEWS_CATEGORIES, validateCatalog, validateNews, validateWiki, type AuthorsFile, type Catalog, type Game, type GameMedia, type NewsArticle, type NewsFile, type WikiArticle, type WikiFile } from '../content/schema';
import { sanitizeHtml } from '../services/sanitize';
import { SITE } from '../config/site';
import { setAssetOverride } from '../config/build';
import { useTitle } from '../ui/common';
import { GameCard } from '../ui/GameCard';
import { BlockEditor, type UploadHandler } from './BlockEditor';
import { blocksToHtml, blocksToMarkdown, markdownToBlocks, NEWS_BLOCK_TYPES, slugify, WIKI_BLOCK_TYPES, type Block } from './blocks';
import { GitHubClient, parseRepo, roleOfLogin, utf8ToBase64, type FileChange, type SaveResult } from './github';
import { ApprovalCenter } from './ApprovalCenter';
import { THEMES } from '../app/prefs';
import { addHistory, htmlToParagraphs, paragraphsToHtml, localToInstant, zoneOptions, describeInstant } from './publishing';
import { blobToBase64, toWebpVariants, MAX_UPLOAD_BYTES } from './images';

interface Draft { catalog: Catalog; news: NewsFile; wiki: WikiFile }
interface Pending { blob: Blob; url: string }
const DRAFT_KEY = 'rasco.admin.draft.v1';
const TOKEN_KEY = 'rasco.admin.token';
const REPO_KEY = 'rasco.admin.repo';
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const today = () => new Date().toISOString().slice(0, 10);
const jsonText = (x: unknown) => JSON.stringify(x, null, 2) + '\n';
const BUNDLED: Draft = { catalog: catalogJson as Catalog, news: newsJson as NewsFile, wiki: wikiJson as WikiFile };

function loadDraft(): Draft {
  try { const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null'); if (d?.catalog && d?.news && d?.wiki) return d; } catch { /* ignore */ }
  return clone(BUNDLED);
}

export function AdminPage() {
  useTitle('管理者モード');
  useEffect(() => {
    const m = document.createElement('meta'); m.name = 'robots'; m.content = 'noindex, nofollow'; document.head.append(m);
    return () => m.remove();
  }, []);
  const [base, setBase] = useState<Draft>(() => clone(BUNDLED));
  const [draft, setDraft] = useState<Draft>(loadDraft);
  const [pending, setPending] = useState<Map<string, Pending>>(new Map());
  const [deletions, setDeletions] = useState<Set<string>>(new Set());
  const [tab, setTab] = useState<'news' | 'wiki' | 'games' | 'save' | 'approval'>('news');
  useEffect(() => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch { /* quota */ } }, [draft]);
  useEffect(() => {
    if (!pending.size) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pending.size]);

  const addPending = (path: string, blob: Blob) => {
    const url = URL.createObjectURL(blob);
    setAssetOverride(path, url);
    setPending((m) => new Map(m).set(path, { blob, url }));
    setDeletions((d) => { const n = new Set(d); n.delete(path); return n; });
  };
  const dropPath = (path: string, published: boolean) => {
    setAssetOverride(path, null);
    setPending((m) => { const n = new Map(m); const p = n.get(path); if (p) URL.revokeObjectURL(p.url); n.delete(path); return n; });
    if (published) setDeletions((d) => new Set(d).add(path));
  };
  const resetDraft = (to: Draft) => {
    for (const [p, v] of pending) { URL.revokeObjectURL(v.url); setAssetOverride(p, null); }
    setPending(new Map()); setDeletions(new Set()); setDraft(clone(to));
  };

  const errors = useMemo(() => [...validateCatalog(draft.catalog), ...validateNews(draft.news, new Set(draft.catalog.games.map((g) => g.id)), new Set(AUTHORS.authors.map((a) => a.id))), ...validateWiki(draft.wiki)], [draft]);
  const changed = useMemo(() => ({
    catalog: jsonText(draft.catalog) !== jsonText(base.catalog),
    news: jsonText(draft.news) !== jsonText(base.news),
    wiki: jsonText(draft.wiki) !== jsonText(base.wiki),
  }), [draft, base]);
  const changeCount = Number(changed.catalog) + Number(changed.news) + Number(changed.wiki) + pending.size + deletions.size;

  return (
    <div className="page admin">
      <header className="page-header">
        <h1>管理者モード</h1>
        <p className="lead">ニュース・Wiki・ゲーム情報を編集し、「保存して送信」で GitHub に確認待ち（プルリクエスト）として送ります。マージされるとサイトに反映されます。</p>
      </header>
      <Connection base={base} onLoaded={(d) => { setBase(d); if (!changeCount || window.confirm('GitHub の最新版を読み込みます。今の下書きは破棄されます。よろしいですか？')) resetDraft(d); }} />
      <div className="admin-tabs" role="tablist" aria-label="編集対象">
        {([['news', 'ニュース'], ['wiki', 'Wiki'], ['games', 'ゲーム情報'], ['save', `保存して送信${changeCount ? `（${changeCount}）` : ''}`], ['approval', '承認センター']] as const).map(([id, l]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={`admin-tab${tab === id ? ' on' : ''}`} onClick={() => setTab(id)}>{l}</button>
        ))}
      </div>
      {tab === 'news' && <NewsEditor news={draft.news} games={draft.catalog.games} onChange={(news) => setDraft({ ...draft, news })} addPending={addPending} pending={pending} />}
      {tab === 'wiki' && <WikiEditor wiki={draft.wiki} onChange={(wiki) => setDraft({ ...draft, wiki })} />}
      {tab === 'games' && <GamesEditor catalog={draft.catalog} onChange={(catalog) => setDraft({ ...draft, catalog })} addPending={addPending} dropPath={dropPath} pending={pending} />}
      {tab === 'approval' && <ApprovalCenter />}
      {tab === 'save' && <SavePanel base={base} draft={draft} changed={changed} pending={pending} deletions={deletions} errors={errors}
        onSaved={() => { setBase(clone(draft)); for (const [p, v] of pending) { URL.revokeObjectURL(v.url); setAssetOverride(p, null); } setPending(new Map()); setDeletions(new Set()); }}
        onDiscard={() => { if (window.confirm('下書きをすべて破棄して、最後に読み込んだ版に戻します。よろしいですか？')) resetDraft(base); }} />}
    </div>
  );
}

/* ---------------------------------------------------------------- connection */
function Connection({ onLoaded }: { base: Draft; onLoaded: (d: Draft) => void }) {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) ?? '');
  const [repo, setRepo] = useState(() => SITE.admin.repo ?? localStorage.getItem(REPO_KEY) ?? '');
  const [state, setState] = useState<string>('');
  const ref = parseRepo(repo, SITE.admin.base);
  const connect = async () => {
    if (!ref) { setState('リポジトリを「所有者/名前」の形で入力してください。'); return; }
    setState('確認中…');
    try {
      const gh = new GitHubClient(token.trim(), ref);
      const u = await gh.user();
      // 08 §2: only allow-listed GitHub accounts (VITE_ADMIN_GITHUB_LOGINS) may use a PAT here
      if (roleOfLogin(u.login, SITE.admin) === 'denied') { sessionStorage.removeItem(TOKEN_KEY); setToken(''); setState(`${u.login} は許可されたアカウントではないため接続しませんでした。トークンは消去しました。`); return; }
      const push = await gh.canPush();
      sessionStorage.setItem(TOKEN_KEY, token.trim()); localStorage.setItem(REPO_KEY, repo.trim());
      setState((push ? `接続しました：${u.login}（書き込み権限あり）` : `${u.login} にはこのリポジトリへの書き込み権限がありません。`) + (SITE.admin.allowedLogins.length ? '' : ' ※許可アカウント一覧（VITE_ADMIN_GITHUB_LOGINS）が未設定です。'));
    } catch (e) { setState(`接続できませんでした（${(e as Error).message}）。トークンとリポジトリ名を確認してください。`); }
  };
  const loadLatest = async () => {
    if (!ref || !token) { setState('先に接続してください。'); return; }
    try {
      const gh = new GitHubClient(token.trim(), ref);
      const [c, n, w] = await Promise.all(['src/content/catalog.json', 'src/content/news.json', 'src/content/wiki.json'].map((p) => gh.readText(p)));
      if (!c || !n || !w) throw new Error('内容ファイルが見つかりません');
      onLoaded({ catalog: JSON.parse(c), news: JSON.parse(n), wiki: JSON.parse(w) });
      setState(`GitHub（${ref.base}）の最新版を読み込みました。`);
    } catch (e) { setState(`読み込めませんでした：${(e as Error).message}`); }
  };
  return (
    <section className="panel">
      <div className="panel-title"><h2>GitHub との接続</h2></div>
      <div className="panel-body grid-fields">
        <label>リポジトリ（所有者/名前）<input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="例：team-rasco/rasco-navigator" disabled={!!SITE.admin.repo} /></label>
        <label>自分の GitHub アクセストークン（fine-grained、対象リポジトリのみ、Contents と Pull requests を Read and write）
          <input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" />
        </label>
        <p className="muted small">トークンはこのタブを閉じると消えます（他の人と共有しないでください。サイトには保存されません）。</p>
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={() => void connect()}>接続を確認</button>
          <button type="button" className="btn" onClick={() => void loadLatest()}>GitHub の最新版を読み込む</button>
          <button type="button" className="btn" onClick={() => { sessionStorage.removeItem(TOKEN_KEY); setToken(''); setState('トークンを消去しました。'); }}>トークンを消去</button>
        </div>
        {state && <p role="status">{state}</p>}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- news */
const AUTHORS = authorsJson as AuthorsFile;
const CATEGORY_JA: Record<string, string> = { official: '公式発表', 'dev-blog': '開発ブログ', 'dev-report': '開発レポート', 'release-notes': 'リリースノート', 'network-notice': 'ネットワーク告知', community: 'コミュニティニュース', 'tech-journal': '技術ジャーナル', press: 'プレスリリース', feature: '特集', archive: '歴史アーカイブ' };

/** Q165: preview in every theme and on PC / phone width */
function PreviewFrame({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<string>(document.documentElement.dataset.theme ?? 'navigator-blue');
  const [device, setDevice] = useState<'pc' | 'phone'>('pc');
  return (
    <section className="admin-preview" aria-label="プレビュー">
      <p className="muted small">プレビュー（公開時の見た目）
        <select value={theme} onChange={(e) => setTheme(e.target.value)} aria-label="プレビューのテーマ">{THEMES.map((t) => <option key={t} value={t}>{t}</option>)}</select>
        <select value={device} onChange={(e) => setDevice(e.target.value as 'pc' | 'phone')} aria-label="プレビューの端末"><option value="pc">PC</option><option value="phone">スマホ幅（390px）</option></select>
      </p>
      <div className="preview-frame" data-theme={theme} style={{ maxWidth: device === 'phone' ? 390 : undefined }}>{children}</div>
    </section>
  );
}

/** Q168/Q169/Q286: scheduled publication, minute precision, any IANA zone, shown with UTC and a DST/ambiguity check */
function Schedule({ a, update }: { a: NewsArticle; update: (p: Partial<NewsArticle>) => void }) {
  const zones = useMemo(zoneOptions, []);
  const [zone, setZone] = useState(a.publishTz ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [local, setLocal] = useState('');
  const r = local ? localToInstant(local, zone) : null;
  return (
    <fieldset><legend>予約公開（任意・分単位）</legend>
      {a.publishAt ? <p className="small">予約中：{describeInstant(a.publishAt, a.publishTz ?? 'UTC')} <button type="button" className="btn-mini" onClick={() => update({ publishAt: null, publishTz: null })}>予約を解除</button></p> : <p className="muted small">予約なし（マージ後すぐ公開）</p>}
      <label>タイムゾーン<input list="tz-list" value={zone} onChange={(e) => setZone(e.target.value)} /></label>
      <datalist id="tz-list">{zones.map((z) => <option key={z} value={z} />)}</datalist>
      <label>現地の日時<input type="datetime-local" step={60} value={local} onChange={(e) => setLocal(e.target.value)} /></label>
      {r && 'error' in r && <p className="notice notice-warn" role="alert">{r.error}</p>}
      {r && 'iso' in r && <>
        <p className="small">{describeInstant(r.iso, zone)}{r.note && <><br /><strong>{r.note}</strong></>}</p>
        <button type="button" className="btn-mini" onClick={() => { update({ publishAt: r.iso, publishTz: zone, date: r.iso.slice(0, 10) }); setLocal(''); }}>この日時で予約する</button>
      </>}
      <p className="muted small">GitHub Actions が約15分ごとに確認して公開します（数分〜十数分の遅れがあり得ます。秒単位の保証はしません）。予約記事も公開リポジトリ上では公開日前に読めるため、機密情報は入れないでください。</p>
    </fieldset>
  );
}
function NewsEditor({ news, games, onChange, addPending, pending }: { news: NewsFile; games: Game[]; onChange: (n: NewsFile) => void; addPending: (p: string, b: Blob) => void; pending: Map<string, Pending> }) {
  const [sel, setSel] = useState<string | null>(news.articles[0]?.id ?? null);
  const a = news.articles.find((x) => x.id === sel) ?? null;
  const update = (patch: Partial<NewsArticle>) => {
    if (!a) return;
    const next = { ...a, ...patch };
    next.bodyHtml = blocksToHtml((next.blocks ?? []) as Block[]);
    onChange({ ...news, articles: news.articles.map((x) => (x.id === a.id ? next : x)) });
  };
  const create = () => {
    const id = `${today()}-${Date.now().toString(36).slice(-4)}`;
    const art: NewsArticle = { id, date: today(), title: { ja: '新しいお知らせ', en: '' }, bodyHtml: '', blocks: [], attachments: [], gameIds: [] };
    onChange({ ...news, articles: [art, ...news.articles] }); setSel(id);
  };
  const duplicate = () => { if (!a) return; const id = `${today()}-${Date.now().toString(36).slice(-4)}`; onChange({ ...news, articles: [{ ...clone(a), id, date: today(), title: { ...a.title, ja: `${a.title.ja}（複製）` }, top: false, pinned: false, history: [], publishAt: null }, ...news.articles] }); setSel(id); };
  const remove = () => { if (a && window.confirm(`「${a.title.ja}」を削除しますか？`)) { onChange({ ...news, articles: news.articles.filter((x) => x.id !== a.id) }); setSel(null); } };
  const onUpload: UploadHandler = async (kind, file) => {
    if (!a) throw new Error('記事を選んでください');
    const name = slugify(file.name.replace(/\.[^.]+$/, ''));
    if (kind === 'image') {
      const p = await toWebpVariants(file, [Math.min(1600, (await createImageBitmap(file)).width)]);
      const v = p.variants[0];
      const path = `/news/${a.id}/${name}.webp`;
      addPending(`public${path}`, v.blob);
      return { path, width: v.width, height: v.height };
    }
    if (file.size > MAX_UPLOAD_BYTES) throw new Error('20MB を超えています');
    const ext = (file.name.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = `/news/${a.id}/${name}.${ext}`;
    addPending(`public${path}`, file);
    return { path };
  };
  const preview = useMemo(() => {
    if (!a) return '';
    let html = sanitizeHtml(a.bodyHtml);
    for (const [p, v] of pending) html = html.split(`"${p.replace(/^public/, '')}"`).join(`"${v.url}"`);
    return html;
  }, [a, pending]);
  return (
    <div className="admin-split">
      <aside className="admin-list">
        <button type="button" className="btn btn-primary" onClick={create}>＋ 新しい記事</button>
        <ul>{news.articles.map((x) => <li key={x.id}><button type="button" className={`list-btn${x.id === sel ? ' on' : ''}`} onClick={() => setSel(x.id)}>{x.date}<br />{x.title.ja}</button></li>)}</ul>
        {!news.articles.length && <p className="muted small">記事はまだありません。</p>}
      </aside>
      {a ? (
        <>
          <section className="admin-edit">
            <div className="grid-fields">
              <label>日付<input type="date" value={a.date} onChange={(e) => update({ date: e.target.value })} /></label>
              <label>タイトル（日本語・必須）<input value={a.title.ja} onChange={(e) => update({ title: { ...a.title, ja: e.target.value } })} /></label>
              <label>タイトル（英語）<input value={a.title.en ?? ''} onChange={(e) => update({ title: { ...a.title, en: e.target.value } })} /></label>
              <label>分類（News Center）<select value={a.category ?? 'official'} onChange={(e) => update({ category: e.target.value as NewsArticle['category'] })}>
                {NEWS_CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_JA[c]}</option>)}</select></label>
              <fieldset><legend>公開名義（操作アカウントとは別。複数選ぶと共同執筆）</legend>
                {AUTHORS.authors.map((au) => <label key={au.id} className="check"><input type="checkbox" checked={a.authorIds?.includes(au.id) ?? false} onChange={(e) => update({ authorIds: e.target.checked ? [...(a.authorIds ?? []), au.id] : (a.authorIds ?? []).filter((x) => x !== au.id) })} /> {au.displayName}</label>)}
              </fieldset>
              <label className="check"><input type="checkbox" checked={!!a.top} onChange={(e) => update({ top: e.target.checked })} /> トップ記事にする</label>
              <label className="check"><input type="checkbox" checked={!!a.pinned} onChange={(e) => update({ pinned: e.target.checked })} /> 一覧の先頭に固定する</label>
              <label>タグ（カンマ区切り）<input value={(a.tags ?? []).join(', ')} onChange={(e) => update({ tags: e.target.value.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 10) })} /></label>
              <Schedule a={a} update={update} />
              <fieldset><legend>関連ゲーム</legend>
                {games.map((g) => <label key={g.id} className="check"><input type="checkbox" checked={a.gameIds?.includes(g.id) ?? false} onChange={(e) => update({ gameIds: e.target.checked ? [...(a.gameIds ?? []), g.id] : (a.gameIds ?? []).filter((x) => x !== g.id) })} /> {g.name}</label>)}
              </fieldset>
            </div>
            <h3>本文（日本語）</h3>
            <BlockEditor label="本文" blocks={(a.blocks ?? []) as Block[]} onChange={(blocks) => update({ blocks })} types={NEWS_BLOCK_TYPES} onUpload={onUpload} />
            <label className="field"><span>本文（英語・任意。人が書いた翻訳だけを入れてください。空行で段落を区切ります）</span>
              <textarea rows={6} lang="en" value={htmlToParagraphs(a.bodyHtmlEn ?? '')} onChange={(e) => update({ bodyHtmlEn: paragraphsToHtml(e.target.value) || null })} /></label>
            <p className="row"><button type="button" className="btn" onClick={duplicate}>この記事を複製</button> <button type="button" className="btn btn-danger" onClick={remove}>この記事を削除</button></p>
          </section>
          <PreviewFrame><article className="article" lang="ja"><h2>{a.title.ja}</h2><time>{a.date}</time><div className="rich" dangerouslySetInnerHTML={{ __html: preview }} /></article></PreviewFrame>
        </>
      ) : <p className="muted">左から記事を選ぶか、新しい記事を作ってください。</p>}
    </div>
  );
}

/* ---------------------------------------------------------------- wiki */
function WikiEditor({ wiki, onChange }: { wiki: WikiFile; onChange: (w: WikiFile) => void }) {
  const [sel, setSel] = useState<string | null>(wiki.articles[0]?.id ?? null);
  const a = wiki.articles.find((x) => x.id === sel) ?? null;
  const [lang, setLang] = useState<'ja' | 'en'>('ja');
  const blocks = useMemo(() => (a ? markdownToBlocks((lang === 'ja' ? a.body.ja : a.body.en) ?? '') : []), [a?.id, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const [local, setLocal] = useState<Block[]>(blocks);
  useEffect(() => setLocal(blocks), [blocks]);
  const update = (patch: Partial<WikiArticle>) => { if (a) onChange({ ...wiki, articles: wiki.articles.map((x) => (x.id === a.id ? { ...x, ...patch } : x)) }); };
  const setBody = (b: Block[]) => { setLocal(b); if (a) update({ body: { ...a.body, [lang]: blocksToMarkdown(b) }, updated: today() }); };
  const create = () => {
    const title = window.prompt('記事のID（半角英数字とハイフン。例：almaz-world）');
    if (!title) return;
    const id = slugify(title);
    if (wiki.articles.some((x) => x.id === id)) { window.alert('同じIDの記事があります'); return; }
    onChange({ ...wiki, articles: [...wiki.articles, { id, version: '1', updated: today(), title: { ja: '新しい記事', en: '' }, body: { ja: '', en: '' }, approvedForPublic: false }] });
    setSel(id);
  };
  const remove = () => { if (a && window.confirm(`「${a.title.ja}」を削除しますか？`)) { onChange({ ...wiki, articles: wiki.articles.filter((x) => x.id !== a.id) }); setSel(null); } };
  return (
    <div className="admin-split">
      <aside className="admin-list">
        <button type="button" className="btn btn-primary" onClick={create}>＋ 新しい記事</button>
        <ul>{wiki.articles.map((x) => <li key={x.id}><button type="button" className={`list-btn${x.id === sel ? ' on' : ''}`} onClick={() => setSel(x.id)}>{x.title.ja}{!x.approvedForPublic && <><br /><span className="small">（非公開）</span></>}</button></li>)}</ul>
        {!wiki.articles.length && <p className="muted small">記事はまだありません。</p>}
      </aside>
      {a ? (
        <>
          <section className="admin-edit">
            <div className="grid-fields">
              <label>タイトル（日本語・必須）<input value={a.title.ja} onChange={(e) => update({ title: { ...a.title, ja: e.target.value } })} /></label>
              <label>タイトル（英語）<input value={a.title.en ?? ''} onChange={(e) => update({ title: { ...a.title, en: e.target.value } })} /></label>
              <label>版<input value={a.version} onChange={(e) => update({ version: e.target.value })} /></label>
              <label className="check"><input type="checkbox" checked={a.approvedForPublic} onChange={(e) => update({ approvedForPublic: e.target.checked })} /> 公開を承認済み（チェックしたものだけがサイトと AI 向け ZIP に載ります）</label>
            </div>
            <div className="row" role="tablist" aria-label="言語">
              <button type="button" role="tab" aria-selected={lang === 'ja'} className={`admin-tab${lang === 'ja' ? ' on' : ''}`} onClick={() => setLang('ja')}>日本語（正本）</button>
              <button type="button" role="tab" aria-selected={lang === 'en'} className={`admin-tab${lang === 'en' ? ' on' : ''}`} onClick={() => setLang('en')}>英語</button>
            </div>
            <BlockEditor key={`${a.id}-${lang}`} label="本文" blocks={local} onChange={setBody} types={WIKI_BLOCK_TYPES} />
            <p><button type="button" className="btn btn-danger" onClick={remove}>この記事を削除</button></p>
          </section>
          <section className="admin-preview" aria-label="プレビュー">
            <p className="muted small">プレビュー</p>
            <article className="article rich" lang={lang}><h2>{lang === 'ja' ? a.title.ja : a.title.en || a.title.ja}</h2><div dangerouslySetInnerHTML={{ __html: sanitizeHtml(blocksToHtml(local)) }} /></article>
          </section>
        </>
      ) : <p className="muted">左から記事を選ぶか、新しい記事を作ってください。</p>}
    </div>
  );
}

/* ---------------------------------------------------------------- games */
function GamesEditor({ catalog, onChange, addPending, dropPath, pending }: { catalog: Catalog; onChange: (c: Catalog) => void; addPending: (p: string, b: Blob) => void; dropPath: (p: string, published: boolean) => void; pending: Map<string, Pending> }) {
  const [sel, setSel] = useState(catalog.games[0]?.id ?? '');
  const g = catalog.games.find((x) => x.id === sel);
  const [realShot, setRealShot] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  if (!g) return null;
  const update = (patch: Partial<Game>) => onChange({ ...catalog, games: catalog.games.map((x) => (x.id === g.id ? { ...x, ...patch } : x)) });
  const setMedia = (media: GameMedia[]) => update({ media, mediaStatus: media.length ? 'available' : g.buildAvailable === false ? 'not_available' : 'awaiting_capture' });
  const noMediaAllowed = g.buildAvailable === false;
  const addShot = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true); setMsg('');
    try {
      const p = await toWebpVariants(file);
      const id = `${slugify(file.name.replace(/\.[^.]+$/, ''))}-${Date.now().toString(36).slice(-4)}`;
      const src = `/media/games/${g.id}/${id}`;
      for (const v of p.variants) addPending(`public${src}-${v.width}.webp`, v.blob);
      setMedia([...g.media, { captureId: id, kind: 'gameplay', src, widths: p.variants.map((v) => v.width), width: p.width, height: p.height, hud: 'normal', alt: { ja: '', en: '' }, caption: { ja: '', en: '' } }]);
      setMsg('追加しました。代替テキストとキャプションを入力してください。'); setRealShot(false);
    } catch (e) { setMsg(`追加できませんでした：${(e as Error).message}`); }
    setBusy(false);
  };
  const removeShot = (m: GameMedia) => {
    if (!window.confirm('この画像を削除しますか？')) return;
    for (const w of m.widths) { const p = `public${m.src}-${w}.webp`; dropPath(p, !pending.has(p)); }
    setMedia(g.media.filter((x) => x.captureId !== m.captureId));
  };
  const setShot = (i: number, patch: Partial<GameMedia>) => setMedia(g.media.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const moveShot = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= g.media.length) return; const n = [...g.media]; [n[i], n[j]] = [n[j], n[i]]; setMedia(n); };
  return (
    <div className="admin-split">
      <aside className="admin-list">
        <ul>{catalog.games.map((x) => <li key={x.id}><button type="button" className={`list-btn${x.id === sel ? ' on' : ''}`} onClick={() => setSel(x.id)}>{x.name}</button></li>)}</ul>
      </aside>
      <section className="admin-edit">
        <div className="grid-fields">
          <label>開発ステータス<select value={g.status} onChange={(e) => { const st = e.target.value as Game['status']; update({ status: st, playUrl: PLAYABLE.has(st) ? g.playUrl : null }); }}>
            {STATUS_GROUPS.map((grp) => (
              <optgroup key={grp} label={ja[`status.group.${grp}` as keyof typeof ja]}>
                {GAME_STATUSES.filter((st) => STATUS_GROUP[st] === grp).map((st) => <option key={st} value={st}>{ja[`status.${st}` as keyof typeof ja]}</option>)}
              </optgroup>
            ))}
          </select><span className="small muted">{ja[`status.desc.${g.status}` as keyof typeof ja]}</span></label>
          <label className="check"><input type="checkbox" checked={g.nearRelease} onChange={(e) => update({ nearRelease: e.target.checked })} /> 近日公開枠に表示</label>
          <label className="check"><input type="checkbox" checked={g.featured} onChange={(e) => update({ featured: e.target.checked })} /> 注目枠に表示</label>
          <label>説明（日本語・必須）<textarea rows={3} value={g.description.ja} onChange={(e) => update({ description: { ...g.description, ja: e.target.value } })} /></label>
          <label>説明（英語）<textarea rows={3} value={g.description.en ?? ''} onChange={(e) => update({ description: { ...g.description, en: e.target.value } })} /></label>
          <label>公開日（公表済みの場合のみ）<input type="date" value={g.releaseDate ?? ''} onChange={(e) => update({ releaseDate: e.target.value || null })} /></label>
          <label>プレイ用 URL（オープンテスト・早期アクセス・公開中・運営中・メンテナンス中のみ、https）<input value={g.playUrl ?? ''} disabled={!PLAYABLE.has(g.status)} onChange={(e) => update({ playUrl: e.target.value.trim() || null })} placeholder="https://…" /></label>
        </div>
        <h3>スクリーンショット（{g.media.length}枚）</h3>
        {noMediaAllowed ? <p className="notice">このタイトルはビルドがないため、画像は追加できません（仕様）。</p> : (
          <div className="upload-box">
            <label className="check"><input type="checkbox" checked={realShot} onChange={(e) => setRealShot(e.target.checked)} /> 実際のゲームのビルドから撮影した、未加工の画面です（生成画像・他作品の画像は不可）</label>
            <label>画像を追加（WebP 480/960/1920 に自動変換）<input type="file" accept="image/png,image/jpeg,image/webp" disabled={!realShot || busy} onChange={(e) => void addShot(e.target.files?.[0])} /></label>
            {msg && <p role="status" className="small">{msg}</p>}
          </div>
        )}
        <ol className="shot-list">
          {g.media.map((m, i) => (
            <li key={m.captureId} className="block">
              <div className="block-bar">
                <strong>{i + 1}. {m.captureId}</strong>
                <span className="block-tools">
                  <button type="button" className="btn-mini" onClick={() => moveShot(i, -1)} disabled={i === 0} aria-label="上へ">↑</button>
                  <button type="button" className="btn-mini" onClick={() => moveShot(i, 1)} disabled={i === g.media.length - 1} aria-label="下へ">↓</button>
                  <button type="button" className="btn-mini danger" onClick={() => removeShot(m)}>削除</button>
                </span>
              </div>
              <div className="grid-fields">
                <label>種類<select value={m.kind} onChange={(e) => setShot(i, { kind: e.target.value as GameMedia['kind'] })}><option value="hero">メイン（ヒーロー）</option><option value="gameplay">ゲームプレイ</option><option value="scenery">景色</option><option value="feature">機能</option></select></label>
                <label>画面表示<select value={m.hud} onChange={(e) => setShot(i, { hud: e.target.value as GameMedia['hud'] })}><option value="normal">通常</option><option value="minimal">最小</option><option value="hidden">非表示</option></select></label>
                <label>代替テキスト（日本語・必須）<input value={m.alt.ja} onChange={(e) => setShot(i, { alt: { ...m.alt, ja: e.target.value } })} /></label>
                <label>代替テキスト（英語）<input value={m.alt.en ?? ''} onChange={(e) => setShot(i, { alt: { ...m.alt, en: e.target.value } })} /></label>
                <label>キャプション（日本語・必須）<input value={m.caption.ja} onChange={(e) => setShot(i, { caption: { ...m.caption, ja: e.target.value } })} /></label>
                <label>キャプション（英語）<input value={m.caption.en ?? ''} onChange={(e) => setShot(i, { caption: { ...m.caption, en: e.target.value } })} /></label>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <section className="admin-preview" aria-label="プレビュー">
        <p className="muted small">プレビュー（カード表示）</p>
        <GameCard game={g} size="normal" />
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------- save */
function SavePanel({ base, draft, changed, pending, deletions, errors, onSaved, onDiscard }: { base: Draft; draft: Draft; changed: { catalog: boolean; news: boolean; wiki: boolean }; pending: Map<string, Pending>; deletions: Set<string>; errors: string[]; onSaved: () => void; onDiscard: () => void }) {
  const [title, setTitle] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  const [msg, setMsg] = useState('');
  const [result, setResult] = useState<SaveResult | null>(null);
  const [publicOk, setPublicOk] = useState(false);
  const [reason, setReason] = useState('');
  const editedIds = draft.news.articles.filter((a) => { const b = base.news.articles.find((x) => x.id === a.id); return b && JSON.stringify({ ...b, history: undefined }) !== JSON.stringify({ ...a, history: undefined }); }).map((a) => a.id);
  const needReason = editedIds.length > 0;
  const files = [
    ...(changed.catalog ? ['src/content/catalog.json'] : []), ...(changed.news ? ['src/content/news.json'] : []), ...(changed.wiki ? ['src/content/wiki.json'] : []),
    ...[...pending.keys()], ...[...deletions].map((d) => `${d}（削除）`),
  ];
  const save = async () => {
    const token = sessionStorage.getItem(TOKEN_KEY); const ref = parseRepo(SITE.admin.repo ?? localStorage.getItem(REPO_KEY), SITE.admin.base);
    if (!token || !ref) { setState('error'); setMsg('先に「GitHub との接続」でトークンとリポジトリを設定してください。'); return; }
    setState('busy'); setMsg('送信中…');
    try {
      const changes: FileChange[] = [];
      if (changed.catalog) changes.push({ path: 'src/content/catalog.json', base64: utf8ToBase64(jsonText(draft.catalog)) });
      // Q15/Q170: an edit of an existing article gets a public history entry with the reason, and is re-approved via the PR
      if (changed.news) changes.push({ path: 'src/content/news.json', base64: utf8ToBase64(jsonText(addHistory(draft.news, editedIds, reason.trim(), today()))) });
      if (changed.wiki) changes.push({ path: 'src/content/wiki.json', base64: utf8ToBase64(jsonText(draft.wiki)) });
      for (const [p, v] of pending) changes.push({ path: p, base64: await blobToBase64(v.blob) });
      for (const d of deletions) changes.push({ path: d, base64: null });
      const gh = new GitHubClient(token, ref);
      const who = (await gh.user()).login;
      const prTitle = title.trim() || `管理画面からの更新（${new Date().toLocaleDateString('ja-JP')}）`;
      const body = [`管理者モードから ${who} が送信しました（操作アカウント）。公開名義は記事データの authorIds に従います。`, '', reason.trim() ? `修正理由: ${reason.trim()}` : '', '公開範囲の確認: 送信者が「機密レベル0（PUBLIC）の内容だけ」であることを確認済み。', '', '変更したファイル:', ...files.map((f) => `- ${f}`), '',
        pending.size ? '新しい画像・ファイルが含まれています。ゲーム画面の場合は、実際のビルドから撮影したものか確認してからマージしてください。' : '',
        'CI（テスト・ビルド・漏えいスキャン）が通ったことを確認してからマージしてください。'].join('\n');
      const r = await gh.saveAsPullRequest(changes, prTitle, body, 'admin');
      setResult(r); setState('done'); setMsg(''); onSaved();
    } catch (e) { setState('error'); setMsg(`送信できませんでした：${(e as Error).message}`); }
  };
  const exportFiles = () => {
    for (const [name, data] of [['catalog.json', draft.catalog], ['news.json', draft.news], ['wiki.json', draft.wiki]] as const) {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([jsonText(data)], { type: 'application/json' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  };
  return (
    <section className="panel">
      <div className="panel-title"><h2>保存して送信</h2></div>
      <div className="panel-body">
        {files.length ? <><p>変更されたファイル：</p><ul>{files.map((f) => <li key={f}><code>{f}</code></li>)}</ul></> : <p className="muted">変更はありません。</p>}
        {errors.length > 0 && <div className="notice notice-warn" role="alert"><p>このままでは保存できません。次の点を直してください：</p><ul>{errors.map((e) => <li key={e}>{e}</li>)}</ul></div>}
        <label className="field">変更の説明（任意）<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例：12月12日のお知らせを追加" /></label>
        {needReason && <label className="field">修正理由（既存の記事を変更したため必須。公開編集履歴に載ります）<input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} /></label>}
        <label className="check"><input type="checkbox" checked={publicOk} onChange={(e) => setPublicOk(e.target.checked)} /> 送信する内容は<strong>一般公開してよいもの（機密レベル0）だけ</strong>です。このリポジトリとプルリクエストは公開されており、予約記事も公開日前に GitHub 上で読めることを理解しました。</label>
        <div className="row">
          <button type="button" className="btn btn-primary" disabled={!files.length || errors.length > 0 || state === 'busy' || !publicOk || (needReason && !reason.trim())} onClick={() => void save()}>保存して送信（プルリクエストを作成）</button>
          <button type="button" className="btn" onClick={exportFiles}>JSON を書き出す（手動用）</button>
          <button type="button" className="btn btn-danger" onClick={onDiscard}>下書きを破棄</button>
        </div>
        {msg && <p role={state === 'error' ? 'alert' : 'status'}>{msg}</p>}
        {result && <p role="status">送信しました。もう一人がレビューしてマージすると公開されます：<a href={result.prUrl} target="_blank" rel="noopener noreferrer">プルリクエスト #{result.prNumber}</a></p>}
      </div>
    </section>
  );
}
