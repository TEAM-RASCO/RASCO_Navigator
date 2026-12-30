// Staff console → ブログ. Write in the blogs this account may write to (team blog for publishers, the own personal
// blog for each founder). Drafts are private; publishing is immediate or scheduled; posts are hidden, never deleted;
// every save is kept as a revision. The database re-checks every action (blog_* functions).
import type { SupabaseClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BlogBody } from '../pages/Blog';
import { defaultSlug, readingMinutes } from '../services/blog';
import { fileUrl } from '../services/files';
import { MediaPicker } from './Media';
import { errText, fmt, type StaffContext } from './shared';
import { Notice } from '../ui/common';

interface Writable { id: string; kind: string; title: string }
interface Row { id: string; blog_id: string; slug: string; title: string; status: 'draft' | 'published' | 'hidden'; version: number; tags: string[]; updated_at: string; published_at: string | null }
interface Full { post: Row & { body_md: string; mood: string | null }; revisions: { version: number; title: string; at: string }[] }
const ST: Record<Row['status'], string> = { draft: '下書き', published: '公開中', hidden: '非表示' };
const DRAFT_KEY = 'rasco-blog-draft-v1';

export function BlogTab({ client, ctx }: { client: SupabaseClient; ctx: StaffContext }) {
  const [blogs, setBlogs] = useState<Writable[] | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [open, setOpen] = useState<string | 'new' | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const load = useCallback(async () => {
    const [b, r] = await Promise.all([client.rpc('blog_writable'), client.rpc('blog_list_mine')]);
    if (b.error || r.error) { setMsg(errText(b.error ?? r.error)); setBlogs([]); return; }
    setBlogs((b.data as Writable[]) ?? []); setRows((r.data as Row[]) ?? []);
  }, [client]);
  useEffect(() => { void load(); }, [load]);
  const shown = useMemo(() => rows.filter((r) => !filter || r.blog_id === filter), [rows, filter]);
  if (blogs === null) return <p className="loading">読み込み中…</p>;
  if (!blogs.length) return <Notice>書き込めるブログがありません。チームブログはオーナー・共同創設者・管理者が、個人ブログは本人（オーナー・共同創設者）だけが書けます。</Notice>;
  if (open) return <Editor client={client} ctx={ctx} blogs={blogs} id={open === 'new' ? null : open} existing={rows.map((r) => r.slug)} onClose={() => { setOpen(null); void load(); }} />;
  return (
    <section>
      <p className="muted">書けるブログ：{blogs.map((b) => b.title).join('、')}。記事は削除されず、非表示にしても記録として残ります。保存のたびに版が残ります。</p>
      {msg && <p role="alert" className="notice">{msg}</p>}
      <p><button type="button" className="btn btn-primary" onClick={() => setOpen('new')}>新しい記事を書く</button>{' '}
        <label>表示するブログ <select value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">すべて</option>{blogs.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select></label></p>
      {shown.length === 0 ? <Notice tone="empty">まだ記事はありません。</Notice> : (
        <table className="admin-table">
          <thead><tr><th>ブログ</th><th>タイトル</th><th>状態</th><th>公開日時</th><th>更新</th></tr></thead>
          <tbody>{shown.map((r) => (
            <tr key={r.id}>
              <td>{blogs.find((b) => b.id === r.blog_id)?.title ?? r.blog_id}</td>
              <td><button type="button" className="linklike" onClick={() => setOpen(r.id)}>{r.title}</button><div className="muted small">/blog/{r.blog_id}/{r.slug}</div></td>
              <td>{ST[r.status]}{r.status === 'published' && r.published_at && new Date(r.published_at) > new Date() ? '（予約）' : ''}</td>
              <td>{fmt(r.published_at)}</td><td>{fmt(r.updated_at)}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
    </section>
  );
}

function Editor({ client, ctx, blogs, id, existing, onClose }: { client: SupabaseClient; ctx: StaffContext; blogs: Writable[]; id: string | null; existing: string[]; onClose: () => void }) {
  const [full, setFull] = useState<Full | null>(null);
  const [blog, setBlog] = useState(blogs[0].id);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState(() => defaultSlug(existing));
  const [body, setBody] = useState('');
  const [tags, setTags] = useState('');
  const [mood, setMood] = useState('');
  const [at, setAt] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(true);
  const reload = useCallback(async (pid: string) => {
    const { data, error } = await client.rpc('blog_get', { p_id: pid });
    if (error) { setMsg(errText(error)); return; }
    const d = data as Full; setFull(d);
    setBlog(d.post.blog_id); setTitle(d.post.title); setSlug(d.post.slug); setBody(d.post.body_md); setTags(d.post.tags.join(', ')); setMood(d.post.mood ?? '');
  }, [client]);
  useEffect(() => {
    if (id) { void reload(id); return; }
    try { const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as { blog: string; title: string; body: string; tags: string; mood: string } | null; if (d) { if (blogs.some((b) => b.id === d.blog)) setBlog(d.blog); setTitle(d.title); setBody(d.body); setTags(d.tags); setMood(d.mood); } } catch { /* ignore */ }
  }, [id, reload, blogs]);
  // unsaved new posts survive a closed tab (this browser only)
  useEffect(() => { if (!id && !full) { try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ blog, title, body, tags, mood })); } catch { /* full */ } } }, [id, full, blog, title, body, tags, mood]);

  const tagList = tags.split(/[,、\s]+/).map((x) => x.trim()).filter(Boolean).slice(0, 12);
  const valid = title.trim() && /^[a-z0-9][a-z0-9-]{0,79}$/.test(slug);
  const save = async (): Promise<Full['post'] | null> => {
    if (!valid) { setMsg('タイトルと URL 名（半角英小文字・数字・ハイフン）を入力してください。'); return null; }
    setBusy(true);
    const { data, error } = await client.rpc('blog_save', { p_id: full?.post.id ?? null, p_expected_version: full?.post.version ?? null, p_blog: blog, p_slug: slug, p_title: title.trim(), p_body_md: body, p_tags: tagList, p_mood: mood.trim() });
    setBusy(false);
    if (error) { setMsg(errText(error)); return null; }
    try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
    const r = data as { id: string; version: number };
    await reload(r.id); setMsg('保存しました。');
    return { ...(full?.post ?? {} as Full['post']), id: r.id, version: r.version };
  };
  const status = async (to: Row['status']) => {
    const saved = await save(); if (!saved) return;
    const when = to === 'published' && at ? new Date(at).toISOString() : null;
    setBusy(true);
    const { error } = await client.rpc('blog_set_status', { p_id: saved.id, p_expected_version: saved.version, p_status: to, p_published_at: when });
    setBusy(false);
    if (error) { setMsg(errText(error)); return; }
    await reload(saved.id);
    setMsg(to === 'published' ? (when && new Date(when) > new Date() ? `予約しました（${fmt(when)} に公開）。` : '公開しました。') : to === 'hidden' ? '非表示にしました（記事は残っています）。' : '下書きに戻しました。');
  };
  const restore = async (v: number) => {
    if (!full) return;
    const { data, error } = await client.rpc('blog_get_revision', { p_id: full.post.id, p_version: v });
    if (error) { setMsg(errText(error)); return; }
    const r = data as { title: string; body_md: string; tags: string[]; mood: string | null };
    setTitle(r.title); setBody(r.body_md); setTags(r.tags.join(', ')); setMood(r.mood ?? ''); setMsg(`版 ${v} の内容を読み込みました。「保存」で新しい版として保存されます。`);
  };
  const area = useRef<HTMLTextAreaElement>(null);
  /** puts a picture on a line of its own at the cursor */
  const insert = (line: string) => {
    const at = area.current?.selectionStart ?? body.length;
    setBody(`${body.slice(0, at).replace(/\n*$/, (m) => (at && m.length < 2 ? '\n\n' : m))}${line}\n\n${body.slice(at).replace(/^\n+/, '')}`);
    area.current?.focus();
  };
  const st = full?.post.status ?? 'draft';
  return (
    <section className="blog-editor">
      <p><button type="button" className="btn" onClick={onClose}>← 一覧に戻る</button> <span className="muted">状態：{ST[st]}{full?.post.published_at ? `・公開日時 ${fmt(full.post.published_at)}` : ''}</span></p>
      {msg && <p role="status" className="notice">{msg}</p>}
      <div className="grid-fields">
        <label>ブログ<select value={blog} disabled={!!full} onChange={(e) => setBlog(e.target.value)}>{blogs.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select></label>
        <label>タイトル<input value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} required /></label>
        <label>URL 名（/blog/{blog}/…）<input value={slug} maxLength={80} onChange={(e) => setSlug(e.target.value.toLowerCase())} pattern="[a-z0-9][a-z0-9-]*" /></label>
        <label>タグ（カンマ区切り・12 個まで）<input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="開発, 日常, 葛藤" /></label>
        <label>今日の気分（任意）<input value={mood} maxLength={40} onChange={(e) => setMood(e.target.value)} placeholder="眠い / 楽しい / 焦り…" /></label>
        <label>公開日時（空欄＝今すぐ。未来の日時で予約）<input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} /></label>
      </div>
      <MediaPicker client={client} ctx={ctx} label="画像を入れる（ライブラリ／新しい画像）" onPick={(m) => insert(`![${(m.alt ?? m.title).replace(/[\][]/g, '')}](${fileUrl(m.path)})`)} />
      <div className={preview ? 'blog-editor-split' : undefined}>
        <label className="blog-editor-text">本文（Markdown：# 見出し、**太字**、*斜体*、&gt; 引用、- 箇条書き、[文字](https://…)、![説明](https://画像)、``` コード、--- 区切り。改行はそのまま反映）
          <textarea ref={area} value={body} onChange={(e) => setBody(e.target.value)} rows={24} maxLength={100000} spellCheck />
          <span className="muted small">{body.length.toLocaleString()} 文字・約 {readingMinutes(body)} 分</span>
        </label>
        {preview && <div className="blog-classic blog-editor-preview" aria-label="プレビュー"><div className="bl-main"><article className="bl-post"><h2 className="bl-post-title">{title || '（タイトル）'}</h2><BlogBody md={body} /></article></div></div>}
      </div>
      <p className="blog-editor-actions">
        <label className="check"><input type="checkbox" checked={preview} onChange={(e) => setPreview(e.target.checked)} /> プレビュー</label>
        <button type="button" className="btn" disabled={busy} onClick={() => void save()}>保存（{st === 'published' ? '公開中の記事を更新' : '下書き'}）</button>
        <button type="button" className="btn btn-primary" disabled={busy || !valid} onClick={() => void status('published')}>{at ? '予約して公開' : st === 'published' ? '保存して公開のまま' : '公開する'}</button>
        {st === 'published' && <button type="button" className="btn" disabled={busy} onClick={() => void status('hidden')}>非表示にする</button>}
        {st !== 'draft' && <button type="button" className="btn" disabled={busy} onClick={() => void status('draft')}>下書きに戻す</button>}
      </p>
      {!!full?.revisions.length && (
        <details><summary>保存された版（{full.revisions.length}）</summary>
          <ul>{full.revisions.map((r) => <li key={r.version}>版 {r.version}・{fmt(r.at)}・{r.title} <button type="button" className="btn-mini" onClick={() => void restore(r.version)}>この版を読み込む</button></li>)}</ul>
        </details>
      )}
    </section>
  );
}
