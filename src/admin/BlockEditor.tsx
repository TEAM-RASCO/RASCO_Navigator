import { useRef, useState } from 'react';
import { emptyBlock, moveBlock, type Block, type BlockType } from './blocks';

const LABEL: Record<BlockType, string> = { p: '段落', h2: '大見出し', h3: '小見出し', ul: '箇条書き', quote: '引用', image: '画像', video: '動画', audio: '音声', file: '添付ファイル' };

export interface UploadHandler {
  /** returns the public path (e.g. /news/<id>/photo.webp) and, for images, the pixel size */
  (kind: 'image' | 'video' | 'audio' | 'file', file: File): Promise<{ path: string; width?: number; height?: number }>;
}

/** Block list editor: add, edit, reorder (drag or ↑↓ buttons), delete. Works with keyboard and touch. */
export function BlockEditor({ blocks, onChange, types, onUpload, label }: { blocks: Block[]; onChange: (b: Block[]) => void; types: BlockType[]; onUpload?: UploadHandler; label: string }) {
  const drag = useRef<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const set = (i: number, b: Block) => onChange(blocks.map((x, j) => (j === i ? b : x)));
  const upload = async (i: number, b: Block, file: File | undefined) => {
    if (!file || !onUpload) return;
    setBusy(b.id); setErr(null);
    try {
      const kind = b.type === 'image' || b.type === 'video' || b.type === 'audio' ? b.type : 'file';
      const r = await onUpload(kind, file);
      if (b.type === 'image') set(i, { ...b, src: r.path, width: r.width ?? 0, height: r.height ?? 0, alt: b.alt || file.name.replace(/\.[^.]+$/, '') });
      else if (b.type === 'video' || b.type === 'audio') set(i, { ...b, src: r.path });
      else if (b.type === 'file') set(i, { ...b, href: r.path, label: b.label || file.name });
    } catch (e) { setErr(`アップロードできませんでした：${(e as Error).message}`); }
    setBusy(null);
  };
  return (
    <div className="blocks" aria-label={label} role="group">
      {blocks.length === 0 && <p className="muted small">下のボタンでブロックを追加してください。</p>}
      <ol className="block-list">
        {blocks.map((b, i) => (
          <li key={b.id} className="block" draggable
            onDragStart={() => { drag.current = i; }} onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); if (drag.current !== null) onChange(moveBlock(blocks, drag.current, i)); drag.current = null; }}>
            <div className="block-bar">
              <span className="block-handle" aria-hidden="true">⋮⋮</span>
              <strong>{LABEL[b.type]}</strong>
              <span className="block-tools">
                <button type="button" className="btn-mini" onClick={() => onChange(moveBlock(blocks, i, i - 1))} disabled={i === 0} aria-label={`${LABEL[b.type]}を上へ`}>↑</button>
                <button type="button" className="btn-mini" onClick={() => onChange(moveBlock(blocks, i, i + 1))} disabled={i === blocks.length - 1} aria-label={`${LABEL[b.type]}を下へ`}>↓</button>
                <button type="button" className="btn-mini danger" onClick={() => onChange(blocks.filter((_, j) => j !== i))} aria-label={`${LABEL[b.type]}を削除`}>削除</button>
              </span>
            </div>
            {(b.type === 'p' || b.type === 'quote') && <textarea aria-label={LABEL[b.type]} rows={4} value={b.text} onChange={(e) => set(i, { ...b, text: e.target.value })} placeholder="本文。**太字** や [リンク](https://…) が使えます" />}
            {(b.type === 'h2' || b.type === 'h3') && <input aria-label={LABEL[b.type]} value={b.text} onChange={(e) => set(i, { ...b, text: e.target.value })} />}
            {b.type === 'ul' && (
              <div className="ul-items">
                {b.items.map((it, k) => (
                  <div key={k} className="row">
                    <input aria-label={`項目 ${k + 1}`} value={it} onChange={(e) => set(i, { ...b, items: b.items.map((x, m) => (m === k ? e.target.value : x)) })} />
                    <button type="button" className="btn-mini" onClick={() => set(i, { ...b, items: b.items.filter((_, m) => m !== k) })} aria-label={`項目 ${k + 1} を削除`}>×</button>
                  </div>
                ))}
                <button type="button" className="btn-mini" onClick={() => set(i, { ...b, items: [...b.items, ''] })}>＋ 項目</button>
              </div>
            )}
            {b.type === 'image' && (
              <div className="grid-fields">
                <label>画像ファイル（WebP に自動変換）<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy === b.id} onChange={(e) => void upload(i, b, e.target.files?.[0])} /></label>
                {b.src && <span className="muted small">{b.src}（{b.width}×{b.height}）</span>}
                <label>代替テキスト（必須）<input value={b.alt} onChange={(e) => set(i, { ...b, alt: e.target.value })} /></label>
                <label>キャプション<input value={b.caption} onChange={(e) => set(i, { ...b, caption: e.target.value })} /></label>
              </div>
            )}
            {(b.type === 'video' || b.type === 'audio') && (
              <div className="grid-fields">
                <label>ファイル（20MB まで）<input type="file" accept={b.type === 'video' ? 'video/mp4,video/webm' : 'audio/mpeg,audio/ogg,audio/wav'} disabled={busy === b.id} onChange={(e) => void upload(i, b, e.target.files?.[0])} /></label>
                <label>または https の URL<input value={b.src} onChange={(e) => set(i, { ...b, src: e.target.value.trim() })} placeholder="https://…" /></label>
                <label>キャプション<input value={b.caption} onChange={(e) => set(i, { ...b, caption: e.target.value })} /></label>
              </div>
            )}
            {b.type === 'file' && (
              <div className="grid-fields">
                <label>ファイル（20MB まで）<input type="file" disabled={busy === b.id} onChange={(e) => void upload(i, b, e.target.files?.[0])} /></label>
                <label>または https の URL<input value={b.href} onChange={(e) => set(i, { ...b, href: e.target.value.trim() })} placeholder="https://…" /></label>
                <label>表示名<input value={b.label} onChange={(e) => set(i, { ...b, label: e.target.value })} /></label>
              </div>
            )}
            {busy === b.id && <p className="muted small" role="status">処理中…</p>}
          </li>
        ))}
      </ol>
      {err && <p role="alert" className="err">{err}</p>}
      <div className="block-add" role="group" aria-label="ブロックを追加">
        {types.map((t) => <button key={t} type="button" className="btn-mini" onClick={() => onChange([...blocks, emptyBlock(t)])}>＋ {LABEL[t]}</button>)}
      </div>
    </div>
  );
}
