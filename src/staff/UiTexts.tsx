// Staff console → 画面の文言 (Q234): correct the interface texts of every language without a new build of the site.
// An empty field goes back to the text built into the site. Placeholders such as {n} have to stay.
import type { SupabaseClient } from '@supabase/supabase-js';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { LOCALES, MESSAGES, type Locale, type MessageKey } from '../i18n';
import { samePlaceholders } from '../services/uiTexts';
import { Notice } from '../ui/common';
import { errText } from './shared';

const PAGE = 40;
const JA = MESSAGES.ja as Record<string, string>;
const KEYS = Object.keys(JA) as MessageKey[];

export function UiTextsTab({ client }: { client: SupabaseClient }) {
  const [loc, setLoc] = useState<Locale>('en');
  const [over, setOver] = useState<Record<string, string>>({});
  const [q, setQ] = useState(''); const [only, setOnly] = useState<'all' | 'missing' | 'changed'>('all');
  const [page, setPage] = useState(0);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await client.from('public_ui_texts').select('locale, key, value').limit(20000);
    if (error) { setMsg(errText(error)); return; }
    setOver(Object.fromEntries(((data as { locale: string; key: string; value: string }[]) ?? []).map((r) => [`${r.locale}:${r.key}`, r.value])));
  }, [client]);
  useEffect(() => { void load(); }, [load]);
  const built = MESSAGES[loc] as Record<string, string | undefined>;
  const value = (k: string) => over[`${loc}:${k}`] ?? built[k] ?? '';
  const missing = KEYS.filter((k) => !value(k)).length;
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return KEYS.filter((k) => (only === 'missing' ? !value(k) : only === 'changed' ? !!over[`${loc}:${k}`] : true) && (!needle || `${k} ${JA[k]} ${value(k)}`.toLowerCase().includes(needle)));
  }, [q, only, over, loc]); // eslint-disable-line react-hooks/exhaustive-deps
  const pages = Math.max(1, Math.ceil(shown.length / PAGE)); const at = Math.min(page, pages - 1);
  const save = async (k: string, v: string) => {
    if (v.trim() && !samePlaceholders(v, JA[k])) { setMsg(`「${k}」：{n} のような記号は、原文と同じものを残してください。`); return; }
    const same = v.trim() === (built[k] ?? ''); // equal to the built-in text: no correction needed
    const { error } = await client.rpc('set_ui_text', { p_locale: loc, p_key: k, p_value: same ? '' : v.trim() });
    if (error) { setMsg(errText(error)); return; }
    setMsg(v.trim() && !same ? '保存しました。サイトを開き直すと反映されます。' : '元の文言に戻しました。');
    setEdit((o) => { const n = { ...o }; delete n[`${loc}:${k}`]; return n; }); void load();
  };
  return (
    <section>
      <p className="muted">ボタンや見出しなど、サイトの画面に出る文言を言語ごとに直せます。空欄で保存すると、もとの文言に戻ります。変更は操作履歴に残ります。</p>
      {msg && <p role="status" className="notice">{msg}</p>}
      <div className="row ui-text-tools">
        <label>言語 <select value={loc} onChange={(e) => { setLoc(e.target.value as Locale); setPage(0); }}>{LOCALES.map((l) => <option key={l} value={l}>{l} — {MESSAGES[l]['meta.langName'] ?? l}</option>)}</select></label>
        <label>表示 <select value={only} onChange={(e) => { setOnly(e.target.value as typeof only); setPage(0); }}><option value="all">すべて</option><option value="missing">未翻訳だけ</option><option value="changed">直したものだけ</option></select></label>
        <label>検索 <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} /></label>
      </div>
      <p className="muted small">未翻訳：{missing} / {KEYS.length}（未翻訳の部分は、サイトでは英語で表示されます）</p>
      {!shown.length ? <Notice tone="empty">該当する文言はありません。</Notice> : (
        <ul className="ui-texts">{shown.slice(at * PAGE, (at + 1) * PAGE).map((k) => {
          const id = `${loc}:${k}`; const cur = edit[id] ?? value(k); const dirty = cur !== value(k);
          return (
            <li key={k}>
              <label htmlFor={`ut-${k}`}><code>{k}</code>{over[id] !== undefined && <span className="badge">修正済み</span>}</label>
              <p className="small" lang="ja">{JA[k]}</p>
              {loc !== 'en' && loc !== 'ja' && <p className="small muted" lang="en">{MESSAGES.en[k]}</p>}
              <div className="row"><textarea id={`ut-${k}`} lang={loc} dir="auto" rows={JA[k].length > 60 ? 3 : 1} maxLength={2000} value={cur} onChange={(e) => setEdit((o) => ({ ...o, [id]: e.target.value }))} />
                <button type="button" className="btn-mini" disabled={!dirty} onClick={() => void save(k, cur)}>保存</button>
                {over[id] !== undefined && <button type="button" className="btn-mini" onClick={() => void save(k, '')}>元に戻す</button>}</div>
            </li>
          );
        })}</ul>
      )}
      {pages > 1 && <p className="row"><button type="button" className="btn-mini" disabled={at === 0} onClick={() => setPage(at - 1)}>← 前</button><span>{at + 1} / {pages}</span><button type="button" className="btn-mini" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>次 →</button></p>}
    </section>
  );
}
