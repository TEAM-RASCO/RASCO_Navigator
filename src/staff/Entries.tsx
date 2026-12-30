// Staff console → 稼働状況・告知: service status, incidents, teasers and archive items; and the contact links in サイト設定.
// One small form engine for all kinds. The database checks every field again and keeps each saved version in the record.
import type { SupabaseClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useId, useState, type FormEvent } from 'react';
import { donationUrl } from '../config/site';
import { gamesSorted } from '../content';
import { fileUrl } from '../services/files';
import type { EntryData, EntryKind } from '../services/entries';
import { Notice } from '../ui/common';
import { MediaPicker } from './Media';
import { errText, fmt, type StaffContext } from './shared';

export interface Row { id: string; data: EntryData; visible: boolean; sort: number; version: number; updated_by: string | null; updated_at: string }
type Field = { k: keyof EntryData; label: string; type?: 'area' | 'select' | 'datetime' | 'image' | 'file'; options?: [string, string][]; max?: number; required?: boolean; pattern?: string; hint?: string };
interface Kind { kind: EntryKind; label: string; lead: string; fields: Field[]; name: (r: Row) => string; start: () => EntryData }

const targets = (): [string, string][] => [['site', 'RASCO Navigator（このサイト）'], ...gamesSorted().map((g) => [g.id, g.name] as [string, string])];
const STATES: [string, string][] = [['operational', '正常'], ['degraded', '一部に不具合'], ['maintenance', 'メンテナンス中'], ['down', '停止中'], ['closed', 'サービス終了']];
const INCIDENT: [string, string][] = [['investigating', '調査中'], ['monitoring', '経過観察中'], ['resolved', '解決済み']];
const TYPES: [string, string][] = [['site', '旧サイト'], ['document', '文書'], ['image', '画像'], ['logo', 'ロゴ'], ['other', 'その他']];
const label = (o: [string, string][], v: string | undefined) => o.find((x) => x[0] === v)?.[1] ?? v ?? '';

export const KINDS: Kind[] = [
  { kind: 'status', label: '稼働状況', lead: '「ネットワーク状況」ページの表に出ます。自動監視ではなく、ここで入れた内容がそのまま表示されます。',
    fields: [{ k: 'state', label: '状態', type: 'select', options: STATES, required: true }, { k: 'note', label: 'ひとこと（任意）', max: 300 }, { k: 'note_en', label: 'ひとこと（英語・任意）', max: 300 }],
    name: (r) => label(targets(), r.id), start: () => ({ state: 'operational' }) },
  { kind: 'incident', label: '障害・メンテナンス', lead: '「ネットワーク状況」ページに記録として残ります。解決するまでは、ホームの上にも表示されます。',
    fields: [{ k: 'title', label: 'タイトル', max: 120, required: true }, { k: 'title_en', label: 'タイトル（英語・任意）', max: 120 }, { k: 'state', label: '状況', type: 'select', options: INCIDENT, required: true },
      { k: 'target', label: '対象', type: 'select', options: targets() }, { k: 'started', label: '発生日時', type: 'datetime', required: true }, { k: 'resolved', label: '解決日時（解決したとき）', type: 'datetime' },
      { k: 'body', label: '内容', type: 'area', max: 4000, required: true }, { k: 'body_en', label: '内容（英語・任意）', type: 'area', max: 4000 }],
    name: (r) => r.data.title ?? r.id, start: () => ({ state: 'investigating', target: 'site', started: new Date().toISOString().slice(0, 16) + 'Z' }) },
  { kind: 'teaser', label: 'ティザー', lead: '作品一覧の上に出ます。まだ発表していない作品名は書かないでください（ここに入れて公開した文章は、誰でも読めます）。',
    fields: [{ k: 'title', label: '見出し（作品名は伏せる）', max: 80, required: true }, { k: 'title_en', label: '見出し（英語・任意）', max: 80 }, { k: 'text', label: '文章', type: 'area', max: 600, required: true },
      { k: 'text_en', label: '文章（英語・任意）', type: 'area', max: 600 }, { k: 'image', label: '画像（任意）', type: 'image' }, { k: 'reveal', label: '公開予定（任意）', pattern: '\\d{4}-\\d{2}(-\\d{2})?', hint: '例：2027-03 または 2027-03-15' }],
    name: (r) => r.data.title ?? r.id, start: () => ({}) },
  { kind: 'archive', label: 'アーカイブ資料', lead: '「アーカイブ」ページに、年代別・プロジェクト別で並びます。公開してよい資料だけを登録してください。',
    fields: [{ k: 'title', label: '資料名', max: 120, required: true }, { k: 'title_en', label: '資料名（英語・任意）', max: 120 }, { k: 'year', label: '年', pattern: '\\d{4}', required: true, hint: '例：2025' },
      { k: 'type', label: '種類', type: 'select', options: TYPES, required: true }, { k: 'project', label: 'プロジェクト（任意）', max: 60 }, { k: 'text', label: '説明（任意）', type: 'area', max: 4000 }, { k: 'text_en', label: '説明（英語・任意）', type: 'area', max: 4000 },
      { k: 'image', label: '見本の画像（任意）', type: 'image' }, { k: 'file', label: 'ダウンロードできるファイル（任意）', type: 'file' }, { k: 'credit', label: '作者・権利表示（任意）', max: 200 }],
    name: (r) => r.data.title ?? r.id, start: () => ({ year: String(new Date().getFullYear()), type: 'document' }) },
];

/** UTC text in the database ↔ the date-time field in the time zone of this device */
export const toLocal = (iso: string | undefined) => { const d = new Date(iso ?? ''); return Number.isNaN(d.getTime()) ? '' : new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
export const fromLocal = (v: string) => { const d = new Date(v); return v && !Number.isNaN(d.getTime()) ? d.toISOString() : ''; };
const compact = (d: EntryData): EntryData => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]).filter(([, v]) => v));
const makeId = (kind: string) => `${kind}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.random().toString(36).slice(2, 6)}`;

export function EntriesTab({ client, ctx }: { client: SupabaseClient; ctx: StaffContext }) {
  const [at, setAt] = useState(0);
  return (
    <section>
      <div className="seg" role="group" aria-label="種類">{KINDS.map((k, i) => <button key={k.kind} type="button" className="btn-mini" aria-pressed={i === at} onClick={() => setAt(i)}>{k.label}</button>)}</div>
      <KindEditor key={KINDS[at].kind} def={KINDS[at]} client={client} ctx={ctx} />
    </section>
  );
}

function KindEditor({ def, client, ctx }: { def: Kind; client: SupabaseClient; ctx: StaffContext }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [open, setOpen] = useState<{ row: Row | null; id: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await client.rpc('entry_list', { p_kind: def.kind });
    if (error) { setMsg(errText(error)); setRows([]); } else setRows((data as Row[]) ?? []);
  }, [client, def.kind]);
  useEffect(() => { void load(); }, [load]);
  if (rows === null) return <p className="loading" role="status">読み込み中…</p>;
  const save = async (id: string, data: EntryData, visible: boolean, sort: number, version: number | null) => {
    const { error } = await client.rpc('entry_save', { p_kind: def.kind, p_id: id, p_data: compact(data), p_visible: visible, p_sort: sort, p_expected_version: version });
    setMsg(error ? errText(error) : visible ? '保存しました（公開中）。' : '保存しました（非公開）。');
    if (!error) { setOpen(null); void load(); }
  };
  const del = async (r: Row) => {
    if (!window.confirm(`「${def.name(r)}」を削除します。よろしいですか？（内容は操作履歴に残ります）`)) return;
    const { error } = await client.rpc('entry_delete', { p_kind: def.kind, p_id: r.id });
    setMsg(error ? errText(error) : '削除しました。'); void load();
  };
  const fixed = def.kind === 'status' ? targets().filter(([id]) => !rows.some((r) => r.id === id)) : null;
  return (
    <div className="entry-kind">
      <p className="muted">{def.lead}</p>
      {msg && <p role="status" className="notice">{msg}</p>}
      {open ? <EntryForm key={open.id} def={def} client={client} ctx={ctx} id={open.id} row={open.row} onSave={save} onCancel={() => setOpen(null)} /> : (
        <>
          {fixed ? (fixed.length > 0 && <p className="row">{fixed.map(([id, l]) => <button key={id} type="button" className="btn-mini" onClick={() => { setMsg(null); setOpen({ row: null, id }); }}>＋ {l}</button>)}</p>)
            : <p><button type="button" className="btn btn-primary" onClick={() => { setMsg(null); setOpen({ row: null, id: makeId(def.kind === 'archive' ? 'arc' : def.kind) }); }}>新しく登録</button></p>}
          {rows.length === 0 ? <Notice tone="empty">まだ登録はありません。</Notice> : (
            <table className="staff-table"><thead><tr><th>名前</th><th>状態</th><th>更新</th><th></th></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.id}><td>{def.name(r)}<div className="muted small"><code>{r.id}</code>{r.data.state ? `・${label(def.kind === 'status' ? STATES : INCIDENT, r.data.state)}` : ''}</div></td>
                  <td>{r.visible ? '公開中' : '非公開'}</td><td className="small">{fmt(r.updated_at)}<br />{r.updated_by ?? '—'}</td>
                  <td><span className="row"><button type="button" className="btn-mini" onClick={() => { setMsg(null); setOpen({ row: r, id: r.id }); }}>編集</button>
                    <button type="button" className="btn-mini" onClick={() => void save(r.id, r.data, !r.visible, r.sort, r.version)}>{r.visible ? '非公開にする' : '公開する'}</button>
                    {!r.visible && <button type="button" className="btn-mini danger" onClick={() => void del(r)}>削除</button>}</span></td></tr>
              ))}</tbody></table>
          )}
        </>
      )}
    </div>
  );
}

function EntryForm({ def, client, ctx, id, row, onSave, onCancel }: { def: Kind; client: SupabaseClient; ctx: StaffContext; id: string; row: Row | null; onSave: (id: string, d: EntryData, visible: boolean, sort: number, version: number | null) => Promise<void>; onCancel: () => void }) {
  const uid = useId();
  const [d, setD] = useState<EntryData>(() => row?.data ?? def.start());
  const [visible, setVisible] = useState(row?.visible ?? false);
  const [sort, setSort] = useState(row?.sort ?? 0);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof EntryData, v: string) => setD((o) => ({ ...o, [k]: v, ...(k === 'state' && def.kind === 'incident' && v === 'resolved' && !o.resolved ? { resolved: new Date().toISOString() } : {}) }));
  const submit = async (e: FormEvent) => { e.preventDefault(); setBusy(true); await onSave(id, d, visible, sort, row?.version ?? null); setBusy(false); };
  return (
    <form className="panel panel-body support-form" onSubmit={(e) => void submit(e)}>
      <h2>{def.kind === 'status' ? label(targets(), id) : row ? '編集' : '新しく登録'} <code className="small">{id}</code></h2>
      {def.fields.map((f) => {
        const fid = `${uid}${f.k}`; const v = d[f.k] ?? '';
        return (
          <div key={f.k} className="field">
            <label htmlFor={fid}>{f.label}</label>
            {f.type === 'area' ? <textarea id={fid} rows={4} maxLength={f.max} required={f.required} value={v} onChange={(e) => set(f.k, e.target.value)} />
              : f.type === 'select' ? <select id={fid} required={f.required} value={v} onChange={(e) => set(f.k, e.target.value)}>{!f.required && <option value="">（なし）</option>}{f.options!.map(([x, l]) => <option key={x} value={x}>{l}</option>)}</select>
              : f.type === 'datetime' ? <input id={fid} type="datetime-local" required={f.required} value={toLocal(v)} onChange={(e) => set(f.k, fromLocal(e.target.value))} />
              : f.type === 'image' || f.type === 'file' ? (
                <div id={fid}>{v ? <p className="row">{f.type === 'image' && <img className="entry-thumb" src={fileUrl(v) ?? ''} alt="" />}<code className="small">{v.split('/').pop()}</code><button type="button" className="btn-mini" onClick={() => set(f.k, '')}>外す</button></p> : null}
                  <MediaPicker client={client} ctx={ctx} any={f.type === 'file'} label="ライブラリから選ぶ" onPick={(m) => set(f.k, m.path)} /></div>
              ) : <input id={fid} maxLength={f.max} required={f.required} pattern={f.pattern} title={f.hint} value={v} onChange={(e) => set(f.k, e.target.value)} />}
            {f.hint && <span className="muted small">{f.hint}</span>}
          </div>
        );
      })}
      {def.kind !== 'incident' && <div className="field"><label htmlFor={`${uid}s`}>並び順（小さいほど上）</label><input id={`${uid}s`} type="number" min={0} max={9999} value={sort} onChange={(e) => setSort(Number(e.target.value) || 0)} /></div>}
      <label className="check"><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} /> サイトに公開する</label>
      <div className="row"><button className="btn btn-primary" type="submit" disabled={busy}>保存</button><button className="btn" type="button" onClick={onCancel}>やめる</button></div>
    </form>
  );
}

const LINKS: { id: string; label: string; type: 'email' | 'url'; hint?: string }[] = [
  { id: 'email', label: '公開する連絡先メール', type: 'email', hint: 'サイトに表示されます。個人のアドレスは入れないでください。' },
  { id: 'contact-form', label: 'お問い合わせフォーム（外部）', type: 'url', hint: '空欄なら、このサイトの中のフォームへ案内します。' },
  { id: 'feedback-form', label: 'フィードバックフォーム（外部）', type: 'url', hint: '空欄なら、このサイトの中のフォームへ案内します。' },
  { id: 'donate', label: '支援（寄付）ページ', type: 'url' },
  { id: 'security-form', label: 'セキュリティ報告フォーム', type: 'url' },
];
export function SiteLinksForm({ client }: { client: SupabaseClient }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await client.rpc('entry_list', { p_kind: 'link' });
    if (error) { setMsg(errText(error)); return; }
    const l = (data as Row[]) ?? []; setRows(l); setVals(Object.fromEntries(l.map((r) => [r.id, r.visible ? r.data.value ?? '' : ''])));
  }, [client]);
  useEffect(() => { void load(); }, [load]);
  const save = async (id: string) => {
    const v = (vals[id] ?? '').trim(); const row = rows.find((r) => r.id === id);
    if (id === 'donate' && v && !donationUrl(v)) { setMsg('支援ページには、TEAM RASCO 自身のページ（https://）だけを登録できます。'); return; }
    if (!v && !row) { setMsg('入力がありません。'); return; }
    // an empty field takes the link down; its last value stays in the record of actions
    const r = await client.rpc('entry_save', { p_kind: 'link', p_id: id, p_data: v ? { value: v } : row!.data, p_visible: !!v, p_sort: 0, p_expected_version: row?.version ?? null });
    const e = r.error ?? (v ? null : (await client.rpc('entry_delete', { p_kind: 'link', p_id: id })).error);
    setMsg(e ? errText(e) : v ? '保存しました。サイトに表示されます。' : 'リンクを外しました。'); void load();
  };
  return (
    <section className="panel panel-body">
      <h2>連絡先・支援リンク</h2>
      <p className="muted small">空欄で保存すると、リンクを外します。未設定のものは、サイト上で「準備中」と表示されます。</p>
      {msg && <p role="status" className="notice">{msg}</p>}
      {LINKS.map((l) => (
        <form key={l.id} className="field" onSubmit={(e) => { e.preventDefault(); void save(l.id); }}>
          <label htmlFor={`sl-${l.id}`}>{l.label}</label>
          <div className="row"><input id={`sl-${l.id}`} type={l.type} maxLength={300} placeholder={l.type === 'url' ? 'https://…' : ''} value={vals[l.id] ?? ''} onChange={(e) => setVals((o) => ({ ...o, [l.id]: e.target.value }))} /><button type="submit" className="btn">保存</button></div>
          {l.hint && <span className="muted small">{l.hint}</span>}
        </form>
      ))}
    </section>
  );
}
