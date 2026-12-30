// News / Wiki CMS: draft → in_review → approved → published → archived (reject / unpublish → draft).
// Text blocks only (media upload to Supabase Storage is not implemented yet: use the GitHub editor for images).
import { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { BlockEditor } from '../admin/BlockEditor';
import { ARTICLE_TEMPLATES } from './templates';
import { ARTICLE_BLOCK_TYPES, blocksToMarkdown, markdownToBlocks, newId, slugify, type Block } from '../admin/blocks';
import { fileUrl } from '../services/files';
import { addToLibrary, MediaPicker } from './Media';
import { gamesSorted } from '../content';
import { MarkdownBody } from '../ui/Published';
import { Notice } from '../ui/common';
import { errText, fmt, LOCALE_STATUS_JA, STATUS_JA, type StaffContext } from './shared';

interface ListRow { id: string; kind: 'news' | 'wiki'; slug: string; status: string; version: number; title: string; updated_at: string; published_at: string | null; original_author: string | null; translations: Record<string, string> | null }
interface Translation { locale: string; title: string; body_md: string; blocks: Block[] | null; status: string; source_version: number; verified_at: string | null }
interface Detail {
  item: { id: string; kind: 'news' | 'wiki'; slug: string; status: string; version: number; game_ids: string[]; published_at: string | null; review_note: string | null; author_snapshot: { display_name?: string } | null };
  translations: Translation[] | null;
  revisions: { id: number; version: number; locale: string; status: string; at: string; title: string }[] | null;
}

export function ArticlesTab({ client, ctx }: { client: SupabaseClient; ctx: StaffContext }) {
  const [rows, setRows] = useState<ListRow[]>([]);
  const [open, setOpen] = useState<string | 'new' | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await client.rpc('cms_list');
    if (error) setMsg(errText(error)); else setRows((data as ListRow[]) ?? []);
  }, [client]);
  useEffect(() => { void load(); }, [load]);
  const can = (c: string) => ctx.capabilities.includes(c);

  if (open) return <Editor client={client} ctx={ctx} id={open} onClose={() => { setOpen(null); void load(); }} />;
  return (
    <section>
      {msg && <Notice tone="warn">{msg}</Notice>}
      <div className="row">{can('content.edit') && <button type="button" className="btn" onClick={() => setOpen('new')}>新しい記事を作成</button>}<button type="button" className="btn" onClick={() => void load()}>再読み込み</button></div>
      {rows.length === 0 ? <Notice tone="empty">記事はまだありません。</Notice> : (
        <table className="staff-table">
          <thead><tr><th>種類</th><th>タイトル</th><th>状態</th><th>執筆者</th><th>翻訳</th><th>更新</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.kind === 'news' ? 'ニュース' : 'Wiki'}</td>
                <td><button type="button" className="linklike" onClick={() => setOpen(r.id)}>{r.title}</button><div className="muted small">/{r.kind}/{r.slug}</div></td>
                <td>{STATUS_JA[r.status] ?? r.status}</td>
                <td>{r.original_author ?? '（不明・移行記事）'}</td>
                <td className="small">{r.translations ? Object.entries(r.translations).map(([l, s]) => `${l}: ${LOCALE_STATUS_JA[s] ?? s}`).join(' / ') : '—'}</td>
                <td className="small">{fmt(r.updated_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Editor({ client, ctx, id, onClose }: { client: SupabaseClient; ctx: StaffContext; id: string; onClose: () => void }) {
  const can = (c: string) => ctx.capabilities.includes(c);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [kind, setKind] = useState<'news' | 'wiki'>('news');
  const [slug, setSlug] = useState('');
  const [title, setTitle] = useState('');
  const [blocks, setBlocks] = useState<Block[]>([]);
  const [games, setGames] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isNew = id === 'new';
  const [mode, setMode] = useState<'blocks' | 'markdown'>('blocks');   // Q159: Word-style blocks or Markdown
  const [mdText, setMdText] = useState('');
  const addPicture = (src: string, alt: string) => {
    if (mode === 'markdown') setMdText((x) => `${x.replace(/\n*$/, '')}\n\n![${alt.replace(/[\][]/g, '')}](${src})\n`);
    else setBlocks((b) => [...b, { id: newId(), type: 'image', src, alt, caption: '', width: 0, height: 0 }]);
  };
  const upload = async (_: string, file: File) => {
    try { const r = await addToLibrary(client, ctx.author_id, file, { title: file.name.replace(/\.[^.]+$/, '').slice(0, 120), alt: '', credit: '' }); return { ...r, path: fileUrl(r.path)! }; } catch (e) { throw new Error(errText(e as Error)); }
  };
  const switchMode = (m: 'blocks' | 'markdown') => {
    if (m === mode) return;
    if (m === 'markdown') setMdText(blocksToMarkdown(blocks)); else setBlocks(markdownToBlocks(mdText));
    setMode(m);
  };
  const applyTemplate = (tid: string) => {
    const tp = ARTICLE_TEMPLATES.find((x) => x.id === tid); if (!tp) return;
    if ((title || blocks.length) && !window.confirm('入力中の内容をテンプレートで置き換えますか？')) return;
    setKind(tp.kind); setTitle(tp.title); setBlocks(markdownToBlocks(tp.md)); setMdText(tp.md);
  };

  const load = useCallback(async (itemId: string) => {
    const { data, error } = await client.rpc('cms_get', { p_id: itemId });
    if (error || !data) { setMsg(errText(error)); return; }
    const d = data as Detail;
    setDetail(d);
    const ja = d.translations?.find((t) => t.locale === 'ja');
    setKind(d.item.kind); setSlug(d.item.slug); setGames(d.item.game_ids ?? []);
    setTitle(ja?.title ?? '');
    setBlocks(Array.isArray(ja?.blocks) && ja!.blocks.length ? ja!.blocks : markdownToBlocks(ja?.body_md ?? ''));
  }, [client]);
  useEffect(() => { if (!isNew) void load(id); }, [id, isNew, load]);

  const run = async (fn: () => PromiseLike<{ error: { code?: string; message?: string } | null; data?: unknown }>, ok: string) => {
    setBusy(true); setMsg(null);
    const { error, data } = await fn();
    setBusy(false);
    if (error) { setMsg(errText(error)); return null; }
    setMsg(ok);
    return data ?? true;
  };
  const save = async () => {
    const cur = mode === 'markdown' ? markdownToBlocks(mdText) : blocks;
    if (mode === 'markdown') setBlocks(cur);
    const md = blocksToMarkdown(cur);
    if (!title.trim()) { setMsg('タイトルを入力してください。'); return; }
    if (isNew) {
      const s = slug || slugify(title);
      const newId = await run(() => client.rpc('cms_create', { p_kind: kind, p_slug: s, p_title: title.trim(), p_body_md: md, p_blocks: cur, p_game_ids: games }), '下書きを作成しました。');
      if (typeof newId === 'string') { onClose(); }
      return;
    }
    const r = await run(() => client.rpc('cms_update', { p_id: id, p_expected_version: detail!.item.version, p_title: title.trim(), p_body_md: md, p_blocks: cur, p_game_ids: games }), '保存しました。');
    if (r) void load(id);
  };
  const transition = async (to: string, label: string) => {
    const r = await run(() => client.rpc('cms_transition', { p_id: id, p_expected_version: detail!.item.version, p_to: to, p_note: note || null }), `${label}しました。`);
    if (r) { setNote(''); void load(id); }
  };
  const rollback = async (revId: number) => {
    const r = await run(() => client.rpc('cms_rollback', { p_id: id, p_expected_version: detail!.item.version, p_revision_id: revId }), 'この版に戻しました（新しい版として保存）。');
    if (r) void load(id);
  };

  const st = detail?.item.status ?? 'draft';
  const actions: [string, string, boolean][] = [
    ['in_review', 'レビューに提出', st === 'draft' && can('content.submit')],
    ['approved', '承認', st === 'in_review' && can('content.review')],
    ['draft', '差し戻し', st === 'in_review' && can('content.review')],
    ['published', '公開', st === 'approved' && can('content.publish')],
    ['draft', '公開を取り下げて下書きへ', (st === 'published' || st === 'approved') && can('content.publish')],
    ['archived', 'アーカイブ', st === 'published' && can('content.publish')],
    ['draft', '下書きに戻す', st === 'archived' && can('content.publish')],
  ];
  const editable = can('content.edit') && st !== 'archived' && !(st === 'in_review' && !can('content.review')) && !((st === 'published' || st === 'approved') && !can('content.publish'));

  return (
    <section>
      <p><button type="button" className="btn" onClick={onClose}>← 一覧へ戻る</button></p>
      {msg && <p role="status" className="notice">{msg}</p>}
      {detail && <p className="muted small">状態: <strong>{STATUS_JA[st]}</strong> · 版 {detail.item.version}{detail.item.published_at ? ` · 公開 ${fmt(detail.item.published_at)}` : ''}{detail.item.author_snapshot?.display_name ? ` · 公開時の執筆者表示: ${detail.item.author_snapshot.display_name}` : ''}{detail.item.review_note ? ` · メモ: ${detail.item.review_note}` : ''}</p>}
      <div className="admin-split" style={{ gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)' }}>
        <div className="admin-edit">
          <div className="field"><label htmlFor="ed-kind">種類</label>
            <select id="ed-kind" value={kind} disabled={!isNew} onChange={(e) => setKind(e.target.value as 'news' | 'wiki')}><option value="news">ニュース</option><option value="wiki">Wiki</option></select></div>
          <div className="field"><label htmlFor="ed-title">タイトル（日本語・原文）</label>
            <input id="ed-title" maxLength={160} value={title} disabled={!editable && !isNew} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="field"><label htmlFor="ed-slug">URL 名（英小文字・数字・ハイフン）</label>
            <input id="ed-slug" value={isNew ? slug : detail?.item.slug ?? ''} disabled={!isNew} placeholder={slugify(title)} pattern="[a-z0-9][a-z0-9-]*" onChange={(e) => setSlug(e.target.value)} /></div>
          <fieldset className="field"><legend>関連するゲーム</legend>
            {gamesSorted().map((g) => <label key={g.id} className="check"><input type="checkbox" disabled={!editable && !isNew} checked={games.includes(g.id)} onChange={(e) => setGames((x) => e.target.checked ? [...x, g.id] : x.filter((y) => y !== g.id))} /> {g.name}</label>)}
          </fieldset>
          {isNew && (
            <div className="field"><label htmlFor="ed-tpl">テンプレート</label>
              <select id="ed-tpl" defaultValue="" onChange={(e) => { applyTemplate(e.target.value); e.target.value = ''; }}>
                <option value="">テンプレートを選ぶ…</option>
                <optgroup label="ニュース">{ARTICLE_TEMPLATES.filter((x) => x.kind === 'news').map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</optgroup>
                <optgroup label="Wiki">{ARTICLE_TEMPLATES.filter((x) => x.kind === 'wiki').map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</optgroup>
              </select></div>
          )}
          <div className="seg" role="group" aria-label="編集方法">
            <button type="button" className="btn-mini" aria-pressed={mode === 'blocks'} onClick={() => switchMode('blocks')}>ブロック（Word 風）</button>
            <button type="button" className="btn-mini" aria-pressed={mode === 'markdown'} onClick={() => switchMode('markdown')}>Markdown</button>
          </div>
          {mode === 'blocks'
            ? <BlockEditor blocks={blocks} onChange={(b) => (editable || isNew) && setBlocks(b)} types={ARTICLE_BLOCK_TYPES} label="本文" onUpload={upload} />
            : <div className="field"><label htmlFor="ed-md">本文（Markdown）</label>
                <textarea id="ed-md" rows={20} value={mdText} disabled={!editable && !isNew} onChange={(e) => setMdText(e.target.value)} style={{ fontFamily: 'ui-monospace, Consolas, monospace' }} /></div>}
          {(editable || isNew) && <MediaPicker client={client} ctx={ctx} label="画像を入れる（ライブラリ／新しい画像）" onPick={(m) => addPicture(fileUrl(m.path)!, m.alt ?? m.title)} />}
          <div className="row">
            {(editable || isNew) && <button type="button" className="btn" disabled={busy} onClick={() => void save()}>{isNew ? '下書きを作成' : '保存'}</button>}
          </div>
          {!isNew && actions.some((a) => a[2]) && (
            <div className="field"><label htmlFor="ed-note">レビューメモ（任意・社内のみ）</label>
              <input id="ed-note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
              <div className="row">{actions.filter((a) => a[2]).map(([to, label]) => <button key={label} type="button" className="btn" disabled={busy} onClick={() => void transition(to, label)}>{label}</button>)}</div>
            </div>
          )}
        </div>
        <div className="admin-preview panel">
          <div className="panel-title"><h2>プレビュー（スタッフのみ表示）</h2></div>
          <div className="panel-body"><h2>{title || '（タイトル未入力）'}</h2><MarkdownBody md={mode === 'markdown' ? mdText : blocksToMarkdown(blocks)} lang="ja" /></div>
        </div>
      </div>
      {detail && <Translations client={client} ctx={ctx} detail={detail} onChange={() => void load(id)} />}
      {detail?.revisions && (
        <details className="panel panel-body"><summary>変更履歴（{detail.revisions.length}）</summary>
          <table className="staff-table"><thead><tr><th>日時</th><th>版</th><th>言語</th><th>タイトル</th><th></th></tr></thead><tbody>
            {detail.revisions.map((r) => <tr key={r.id}><td>{fmt(r.at)}</td><td>{r.version}</td><td>{r.locale}</td><td>{r.title}</td>
              <td>{r.locale === 'ja' && editable && <button type="button" className="btn" disabled={busy} onClick={() => void rollback(r.id)}>この版に戻す</button>}</td></tr>)}
          </tbody></table>
        </details>
      )}
    </section>
  );
}

const LOCALES = ['en', 'ru', 'ko', 'fr', 'ar'] as const;
const LOCALE_NAME: Record<string, string> = { en: 'English', ru: 'Русский', ko: '한국어', fr: 'Français', ar: 'العربية' };

function Translations({ client, ctx, detail, onChange }: { client: SupabaseClient; ctx: StaffContext; detail: Detail; onChange: () => void }) {
  const can = (c: string) => ctx.capabilities.includes(c);
  const [loc, setLoc] = useState<string>('en');
  const cur = detail.translations?.find((t) => t.locale === loc);
  const [title, setTitle] = useState(cur?.title ?? '');
  const [body, setBody] = useState(cur?.body_md ?? '');
  const [machine, setMachine] = useState(cur?.status === 'MACHINE_TRANSLATED');
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { setTitle(cur?.title ?? ''); setBody(cur?.body_md ?? ''); setMachine(cur?.status === 'MACHINE_TRANSLATED'); setMsg(null); }, [cur, loc]);
  if (!can('translation.edit') && !can('translation.review')) return null;
  const save = async () => {
    const { error } = await client.rpc('cms_save_translation', { p_id: detail.item.id, p_locale: loc, p_title: title.trim(), p_body_md: body, p_blocks: null, p_machine: machine });
    setMsg(error ? errText(error) : '翻訳を保存しました。'); if (!error) onChange();
  };
  const review = async (ok: boolean) => {
    const { error } = await client.rpc('cms_review_translation', { p_id: detail.item.id, p_locale: loc, p_verified: ok });
    setMsg(error ? errText(error) : ok ? '確認済みにしました。' : '下書きに戻しました。'); if (!error) onChange();
  };
  return (
    <details className="panel panel-body" open>
      <summary>翻訳（原文は日本語）</summary>
      <div className="row" role="group" aria-label="言語">
        {LOCALES.map((l) => { const s = detail.translations?.find((t) => t.locale === l)?.status; return <button key={l} type="button" className={`admin-tab${loc === l ? ' on' : ''}`} onClick={() => setLoc(l)}>{LOCALE_NAME[l]}{s ? `（${LOCALE_STATUS_JA[s]}）` : ''}</button>; })}
      </div>
      <p className="muted small">確認済み（人が原文と照合したもの）以外の翻訳は、公開ページで「暫定翻訳」と表示されます。下書き・要更新の翻訳は公開されず、日本語の原文が表示されます。</p>
      {msg && <p role="status">{msg}</p>}
      <div className="field"><label htmlFor="tr-title">タイトル</label><input id="tr-title" dir="auto" lang={loc} maxLength={160} value={title} disabled={!can('translation.edit')} onChange={(e) => setTitle(e.target.value)} /></div>
      <div className="field"><label htmlFor="tr-body">本文（## 見出し、- 箇条書き が使えます）</label><textarea id="tr-body" dir="auto" lang={loc} rows={10} value={body} disabled={!can('translation.edit')} onChange={(e) => setBody(e.target.value)} /></div>
      {can('translation.edit') && <label className="check"><input type="checkbox" checked={machine} onChange={(e) => setMachine(e.target.checked)} /> 機械翻訳を使った（未確認として扱われます）</label>}
      <div className="row">
        {can('translation.edit') && <button type="button" className="btn" disabled={!title.trim()} onClick={() => void save()}>翻訳を保存</button>}
        {can('translation.review') && cur && <button type="button" className="btn" onClick={() => void review(true)}>原文と照合して確認済みにする</button>}
        {can('translation.review') && cur && <button type="button" className="btn" onClick={() => void review(false)}>差し戻す</button>}
      </div>
    </details>
  );
}
