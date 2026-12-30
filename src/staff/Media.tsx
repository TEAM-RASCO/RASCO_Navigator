// Shared media library (Q166 follow-up): pictures, logos and PDFs for blogs, articles and entries. Everyone who may write can
// use every file; a file in use cannot be deleted. Pictures are converted to WebP (max 1920 px) and lose their camera data.
import type { SupabaseClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { CENTER, fileUrl, readImage, removeFile, renderCrop, uploadFile } from '../services/files';
import { Notice } from '../ui/common';
import { errText, fmt, type StaffContext } from './shared';

export interface MediaItem { id: string; path: string; title: string; alt: string | null; credit: string | null; width: number | null; height: number | null; bytes: number; uploaded_by: string | null; mine: boolean; uses: number; created_at: string }
export const isPicture = (path: string) => !path.endsWith('.pdf');
const MAX_FILE = 10 * 1024 * 1024;
const size = (n: number) => (n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** converts, uploads and registers one file; returns its path */
export async function addToLibrary(client: SupabaseClient, authorId: string, file: File, text: { title: string; alt: string; credit: string }): Promise<{ path: string; width: number; height: number }> {
  let blob: Blob = file, width: number | null = null, height: number | null = null;
  if (file.type !== 'application/pdf') {
    const img = await readImage(file);
    ({ width, height } = img);
    if (file.type !== 'image/gif') ({ blob, width, height } = await renderCrop(img, img.width / img.height, CENTER, 1920, 4_000_000)); // GIF stays as it is (animation)
    img.close();
  }
  if (blob.size > MAX_FILE) throw new Error('10MB より大きいファイルは登録できません。');
  const path = await uploadFile(client, 'media', authorId, new Date().toISOString().slice(0, 10), blob);
  const { error } = await client.rpc('media_add', { p_path: path, p_title: text.title, p_alt: text.alt, p_credit: text.credit, p_width: width, p_height: height, p_bytes: blob.size });
  if (error) { await removeFile(client, path); throw error; }
  return { path, width: width ?? 0, height: height ?? 0 };
}

function useLibrary(client: SupabaseClient) {
  const [items, setItems] = useState<MediaItem[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await client.rpc('media_list');
    if (error) { setMsg(errText(error)); setItems([]); } else setItems((data as MediaItem[]) ?? []);
  }, [client]);
  useEffect(() => { void load(); }, [load]);
  return { items, msg, setMsg, load };
}

function AddForm({ client, ctx, onAdded }: { client: SupabaseClient; ctx: StaffContext; onAdded: (msg: string) => void }) {
  const id = useId();
  const [file, setFile] = useState<File | null>(null);
  const [f, setF] = useState({ title: '', alt: '', credit: '' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // not a <form>: this block is also used inside other forms
  const submit = async () => {
    if (!file || !f.title.trim()) { setErr(file ? '名前を入れてください。' : 'ファイルを選んでください。'); return; }
    setBusy(true); setErr(null);
    try { await addToLibrary(client, ctx.author_id, file, f); setFile(null); setF({ title: '', alt: '', credit: '' }); if (input.current) input.current.value = ''; onAdded('登録しました。'); } catch (x) { setErr(errText(x as Error)); }
    setBusy(false);
  };
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((o) => ({ ...o, [k]: e.target.value }));
  return (
    <div className="panel panel-body support-form" role="group" aria-label="ファイルを追加">
      <h3>ファイルを追加</h3>
      <label htmlFor={`${id}f`}>画像（PNG・JPEG・WebP・GIF）または PDF、10MB まで</label>
      <input ref={input} id={`${id}f`} type="file" accept="image/png,image/jpeg,image/webp,image/gif,application/pdf" onChange={(e) => { const x = e.target.files?.[0] ?? null; setFile(x); if (x) setF((o) => ({ ...o, title: o.title || x.name.replace(/\.[^.]+$/, '').slice(0, 120) })); }} />
      <label htmlFor={`${id}t`}>名前（管理用）</label><input id={`${id}t`} maxLength={120} value={f.title} onChange={set('title')} />
      <label htmlFor={`${id}a`}>画像の説明（見えない人にも伝わる文章）</label><input id={`${id}a`} maxLength={300} value={f.alt} onChange={set('alt')} />
      <label htmlFor={`${id}c`}>作者・権利表示（任意）</label><input id={`${id}c`} maxLength={200} value={f.credit} onChange={set('credit')} />
      <p className="muted small">登録したファイルは、URL を知っていれば誰でも見られます。非公開の資料や、権利のない画像は入れないでください。</p>
      <button className="btn" type="button" disabled={busy} onClick={() => void submit()}>{busy ? '登録中…' : '登録'}</button>
      {err && <p role="alert">{err}</p>}
    </div>
  );
}

const Thumb = ({ m }: { m: MediaItem }) => (isPicture(m.path) ? <img src={fileUrl(m.path) ?? ''} alt="" loading="lazy" decoding="async" /> : <span className="media-pdf">PDF</span>);

export function MediaTab({ client, ctx }: { client: SupabaseClient; ctx: StaffContext }) {
  const { items, msg, setMsg, load } = useLibrary(client);
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<MediaItem | null>(null);
  const shown = useMemo(() => (items ?? []).filter((m) => `${m.title} ${m.alt ?? ''} ${m.credit ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())), [items, q]);
  const save = async (e: FormEvent) => {
    e.preventDefault(); if (!edit) return;
    const { error } = await client.rpc('media_update', { p_id: edit.id, p_title: edit.title, p_alt: edit.alt ?? '', p_credit: edit.credit ?? '' });
    setMsg(error ? errText(error) : '保存しました。'); if (!error) { setEdit(null); void load(); }
  };
  const remove = async (m: MediaItem) => {
    if (!window.confirm(`「${m.title}」を削除します。元に戻せません。よろしいですか？`)) return;
    const { data, error } = await client.rpc('media_remove', { p_id: m.id });
    if (!error) await removeFile(client, data as string);
    setMsg(error ? errText(error) : '削除しました。'); void load();
  };
  const copy = async (m: MediaItem) => { try { await navigator.clipboard.writeText(fileUrl(m.path) ?? ''); setMsg('URL をコピーしました。'); } catch { setMsg(fileUrl(m.path)); } };
  return (
    <section>
      <p className="muted">ブログ・記事・アーカイブなどで使う画像と PDF の置き場所です。登録したファイルは、記事を書ける人全員が使えます。</p>
      {msg && <p role="status" className="notice">{msg}</p>}
      <AddForm client={client} ctx={ctx} onAdded={(m) => { setMsg(m); void load(); }} />
      <label className="field"><span>検索</span><input type="search" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      {items === null ? <p className="loading" role="status">読み込み中…</p> : !shown.length ? <Notice tone="empty">{items.length ? '見つかりませんでした。' : 'まだファイルはありません。'}</Notice> : (
        <ul className="media-grid">{shown.map((m) => (
          <li key={m.id}>
            <Thumb m={m} />
            {edit?.id === m.id ? (
              <form onSubmit={(e) => void save(e)}>
                <label>名前<input required maxLength={120} value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></label>
                <label>画像の説明<input maxLength={300} value={edit.alt ?? ''} onChange={(e) => setEdit({ ...edit, alt: e.target.value })} /></label>
                <label>作者・権利表示<input maxLength={200} value={edit.credit ?? ''} onChange={(e) => setEdit({ ...edit, credit: e.target.value })} /></label>
                <div className="row"><button className="btn-mini" type="submit">保存</button><button className="btn-mini" type="button" onClick={() => setEdit(null)}>やめる</button></div>
              </form>
            ) : (
              <>
                <strong>{m.title}</strong>
                <span className="muted small">{m.width ? `${m.width}×${m.height}・` : ''}{size(m.bytes)}・{m.uploaded_by ?? '—'}・{fmt(m.created_at)}</span>
                <span className="muted small">{m.uses ? `使用中：${m.uses} か所` : '未使用'}{m.credit ? `・${m.credit}` : ''}</span>
                <div className="row"><button type="button" className="btn-mini" onClick={() => void copy(m)}>URL をコピー</button><button type="button" className="btn-mini" onClick={() => setEdit(m)}>編集</button>
                  <button type="button" className="btn-mini danger" disabled={m.uses > 0 || !(m.mine || ctx.capabilities.includes('content.publish'))} title={m.uses ? '使用中のため削除できません' : undefined} onClick={() => void remove(m)}>削除</button></div>
              </>
            )}
          </li>
        ))}</ul>
      )}
    </section>
  );
}

/** choose a file from the library (or add one) without leaving the editor */
export function MediaPicker({ client, ctx, any = false, label, onPick }: { client: SupabaseClient; ctx: StaffContext; /** PDFs too */ any?: boolean; label: string; onPick: (m: MediaItem) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="media-picker">
      <button type="button" className="btn-mini" aria-expanded={open} onClick={() => setOpen(!open)}>{label}</button>
      {open && <PickerBody client={client} ctx={ctx} any={any} onPick={(m) => { onPick(m); setOpen(false); }} />}
    </div>
  );
}
function PickerBody({ client, ctx, any, onPick }: { client: SupabaseClient; ctx: StaffContext; any: boolean; onPick: (m: MediaItem) => void }) {
  const { items, msg, setMsg, load } = useLibrary(client);
  const [add, setAdd] = useState(false);
  const shown = (items ?? []).filter((m) => any || isPicture(m.path));
  return (
    <div className="panel panel-body">
      {msg && <p role="status">{msg}</p>}
      {items === null ? <p className="loading" role="status">読み込み中…</p> : !shown.length ? <p className="muted small">まだファイルはありません。</p> : (
        <ul className="media-grid compact">{shown.map((m) => <li key={m.id}><button type="button" onClick={() => onPick(m)}><Thumb m={m} /><span>{m.title}</span></button></li>)}</ul>
      )}
      <button type="button" className="btn-mini" aria-expanded={add} onClick={() => setAdd(!add)}>＋ 新しいファイルを追加</button>
      {add && <AddForm client={client} ctx={ctx} onAdded={(m) => { setMsg(m); setAdd(false); void load(); }} />}
    </div>
  );
}
