// Own profile picture and cover: choose a file, move and zoom the visible part, save. Pictures are converted to WebP in the
// browser (camera data such as the place is removed) and stored in the own folder of the bucket `avatars`.
import type { SupabaseClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { CENTER, cropRect, fileUrl, readImage, removeFile, renderCrop, uploadFile, type Crop } from '../services/files';
import { fetchLiveProfiles } from '../services/profiles';
import { ProfilePicture } from '../pages/Info';
import { errText } from './shared';

const KIND = {
  avatar: { label: 'アイコン画像', ratio: 1, out: 512, w: 240, h: 240, bytes: 900_000, hint: '正方形で保存し、丸く表示します。' },
  cover: { label: 'カバー画像', ratio: 4, out: 1600, w: 480, h: 120, bytes: 900_000, hint: '投稿者ページの上に、横長（4:1）で表示します。' },
} as const;

export function PictureField({ client, authorId, name, kind, path, onSaved }: { client: SupabaseClient; authorId: string; name: string; kind: keyof typeof KIND; path: string | null; onSaved: () => void }) {
  const k = KIND[kind]; const id = useId();
  const [img, setImg] = useState<ImageBitmap | null>(null);
  const [crop, setCrop] = useState<Crop>(CENTER);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; c: Crop } | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const c = canvas.current; const g = c?.getContext('2d');
    if (!c || !g || !img) return;
    const r = cropRect(img.width, img.height, k.ratio, crop);
    g.clearRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high';
    g.drawImage(img, r.sx, r.sy, r.sw, r.sh, 0, 0, c.width, c.height);
  }, [img, crop, k.ratio]);
  useEffect(() => () => img?.close(), [img]);

  /** moves the picture by a distance given in preview pixels; the stored centre never leaves the picture */
  const shift = useCallback((from: Crop, dx: number, dy: number): Crop => {
    if (!img) return from;
    const r = cropRect(img.width, img.height, k.ratio, from);
    const n = cropRect(img.width, img.height, k.ratio, { ...from, x: (r.sx + r.sw / 2 - (dx * r.sw) / k.w) / img.width, y: (r.sy + r.sh / 2 - (dy * r.sh) / k.h) / img.height });
    return { zoom: from.zoom, x: (n.sx + n.sw / 2) / img.width, y: (n.sy + n.sh / 2) / img.height };
  }, [img, k]);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setMsg(null);
    try { setImg(await readImage(f)); setCrop(CENTER); } catch (e) { setMsg((e as Error).message); }
    if (file.current) file.current.value = '';
  };
  const store = async (next: string) => {
    const { data, error } = await client.rpc('set_my_picture', { p_kind: kind, p_path: next });
    if (error) { if (next) await removeFile(client, next); throw error; }
    await removeFile(client, data as string | null);
    void fetchLiveProfiles(true);
    onSaved();
  };
  const run = async (job: () => Promise<void>, done: string) => { setBusy(true); setMsg(null); try { await job(); setMsg(done); } catch (e) { setMsg(errText(e as Error)); } setBusy(false); };
  const save = () => run(async () => {
    const r = await renderCrop(img!, k.ratio, crop, k.out, k.bytes);
    await store(await uploadFile(client, 'avatars', authorId, kind, r.blob));
    setImg(null);
  }, `${k.label}を保存しました。サイトにもすぐ反映されます。`);
  const down = (e: PointerEvent<HTMLCanvasElement>) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, c: crop }; };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current; if (!d) return;
    const s = k.w / e.currentTarget.getBoundingClientRect().width;
    setCrop(shift(d.c, (e.clientX - d.x) * s, (e.clientY - d.y) * s));
  };
  const keys = (e: KeyboardEvent) => {
    const d = ({ ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] } as Record<string, [number, number]>)[e.key];
    if (d) { e.preventDefault(); setCrop((c) => shift(c, d[0], d[1])); }
  };
  const url = fileUrl(path);
  return (
    <fieldset className="picture-field" data-kind={kind}>
      <legend>{k.label}</legend>
      {img ? (
        <>
          <canvas ref={canvas} width={k.w} height={k.h} tabIndex={0} role="img" aria-label={`${k.label}の切り抜き（ドラッグまたは矢印キーで位置を変えられます）`} className={`crop crop-${kind}`}
            onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onKeyDown={keys} />
          <label htmlFor={`${id}z`}>拡大</label>
          <input id={`${id}z`} type="range" min={1} max={5} step={0.05} value={crop.zoom} onChange={(e) => setCrop((c) => shift({ ...c, zoom: Number(e.target.value) }, 0, 0))} />
          <p className="muted small">ドラッグか矢印キーで位置を変えられます。</p>
          <div className="row"><button type="button" className="btn btn-primary" disabled={busy} onClick={() => void save()}>{busy ? '保存中…' : 'この範囲で保存'}</button>
            <button type="button" className="btn" disabled={busy} onClick={() => setImg(null)}>やめる</button></div>
        </>
      ) : (
        <>
          {kind === 'avatar' ? <ProfilePicture path={path} name={name} size={96} label={path ? '現在のアイコン画像' : undefined} /> : url ? <img className="crop crop-cover" src={url} alt="現在のカバー画像" /> : <p className="muted small">未設定（テーマの色で表示）</p>}
          <div className="row">
            <label className="btn file-btn" htmlFor={`${id}f`}>{path ? '画像を変更' : '画像を選ぶ'}</label>
            <input ref={file} id={`${id}f`} className="sr-only" type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={busy} onChange={(e) => void pick(e.target.files?.[0])} />
            {path && <button type="button" className="btn" disabled={busy} onClick={() => { if (window.confirm(`${k.label}を外します。よろしいですか？`)) void run(() => store(''), `${k.label}を外しました。`); }}>外す</button>}
          </div>
          <p className="muted small">{k.hint}PNG・JPEG・WebP・GIF、20MB まで。自分に権利のある画像を使ってください。</p>
        </>
      )}
      {msg && <p role="status">{msg}</p>}
    </fieldset>
  );
}
