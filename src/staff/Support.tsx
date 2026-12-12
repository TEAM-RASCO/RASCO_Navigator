// Support / feedback inbox (support.read to view, support.manage to change). Recipient addresses are not shown here.
import { useCallback, useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Notice } from '../ui/common';
import { errText, fmt, type StaffContext } from './shared';

const STATUSES = ['NEW', 'IN_PROGRESS', 'REPLIED', 'RESOLVED', 'SPAM'] as const;
const STATUS_JA: Record<string, string> = { NEW: '新規', IN_PROGRESS: '対応中', REPLIED: '返信済み', RESOLVED: '解決', SPAM: 'スパム' };
const DELIVERY_JA: Record<string, string> = { pending: '送信待ち', accepted: 'メール業者が受理', failed: '送信失敗（再試行あり）', disabled: '送信未設定（保存のみ）' };
const ROLE_JA: Record<string, string> = { rasco_to: 'TEAM RASCO 公式（宛先）', milo_cc: 'Milo 業務用（CC）' };

interface Row { id: string; display_id: string; kind: 'inquiry' | 'feedback'; category: string; game: string | null; subject: string; status: string; created_at: string; assigned_to: string | null; delivery: Record<string, string> | null }
interface Detail {
  ticket: Row & { body: string; contact_name: string | null; reply_email: string | null; diagnostics: Record<string, string> | null; closed_at: string | null };
  delivery: { recipient_role: string; state: string; attempts: number; last_error: string | null }[] | null;
  notes: { note: string; at: string; author: string | null }[] | null;
}

export function SupportTab({ client, ctx }: { client: SupabaseClient; ctx: StaffContext }) {
  const manage = ctx.capabilities.includes('support.manage');
  const [rows, setRows] = useState<Row[]>([]);
  const [kind, setKind] = useState(''); const [status, setStatus] = useState(''); const [q, setQ] = useState('');
  const [open, setOpen] = useState<Detail | null>(null);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await client.rpc('support_list', { p_kind: kind || null, p_status: status || null, p_query: q.trim() || null });
    if (error) setMsg(errText(error)); else setRows((data as Row[]) ?? []);
  }, [client, kind, status, q]);
  useEffect(() => { void load(); }, [load]);
  const show = async (id: string) => {
    const { data, error } = await client.rpc('support_get', { p_id: id });
    if (error) setMsg(errText(error)); else { setOpen(data as Detail); setNote(''); }
  };
  const update = async (st: string | null, assign: boolean) => {
    if (!open) return;
    const { error } = await client.rpc('support_update', { p_id: open.ticket.id, p_status: st, p_assign_to_me: assign, p_note: note.trim() || null });
    if (error) { setMsg(errText(error)); return; }
    setMsg('更新しました。'); void show(open.ticket.id); void load();
  };

  if (open) {
    const t = open.ticket;
    return (
      <section>
        <p><button type="button" className="btn" onClick={() => setOpen(null)}>← 一覧へ戻る</button></p>
        {msg && <p role="status">{msg}</p>}
        <h2>{t.display_id} — {t.subject}</h2>
        <p className="muted small">{t.kind === 'inquiry' ? 'お問い合わせ' : 'ご意見'} · {t.category} · {t.game ?? '指定なし'} · {fmt(t.created_at)} · 状態: {STATUS_JA[t.status]}</p>
        <div className="panel panel-body"><p style={{ whiteSpace: 'pre-wrap' }} dir="auto">{t.body}</p></div>
        <p>名前: {t.contact_name ?? '（未記入）'} · 返信先: {t.reply_email ?? '（なし：直接の返信はできません）'}</p>
        {t.reply_email && <ReplyByMail to={t.reply_email} ticket={t.display_id} subject={t.subject} />}
        {t.diagnostics && <details><summary>診断情報（送信者が同意したもの）</summary><dl className="diag-list">{Object.entries(t.diagnostics).map(([k, v]) => <div key={k}><dt>{k}</dt><dd><code>{v}</code></dd></div>)}</dl></details>}
        {(open.delivery ?? []).every((d) => d.state === 'disabled') ? (
          <p className="muted small">自動メール送信は使っていません。上の「メールで返信」から手動で返信してください。</p>
        ) : (<>
        <h3>メール配信の状況</h3>
        <p className="muted small">「受理」はメール業者が受け付けた状態で、受信箱への到着そのものを保証するものではありません。</p>
        <ul>{(open.delivery ?? []).map((d) => <li key={d.recipient_role}>{ROLE_JA[d.recipient_role] ?? d.recipient_role}: {DELIVERY_JA[d.state] ?? d.state}（試行 {d.attempts} 回{d.last_error ? `・${d.last_error}` : ''}）</li>)}</ul>
        </>)}
        <h3>社内メモ</h3>
        <ul>{(open.notes ?? []).map((n, i) => <li key={i}><span className="muted small">{fmt(n.at)} {n.author ?? ''}</span><br />{n.note}</li>)}</ul>
        {manage && (
          <div className="field">
            <label htmlFor="sup-note">メモを追加（社内のみ・送信者には届きません）</label>
            <textarea id="sup-note" rows={3} maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} />
            <div className="row">
              <button type="button" className="btn" onClick={() => void update(null, true)}>自分の担当にする{note ? '＋メモ保存' : ''}</button>
              {STATUSES.filter((s) => s !== t.status).map((s) => <button key={s} type="button" className="btn" onClick={() => void update(s, false)}>「{STATUS_JA[s]}」にする</button>)}
            </div>
          </div>
        )}
      </section>
    );
  }
  return (
    <section>
      {msg && <Notice tone="warn">{msg}</Notice>}
      <div className="row">
        <select aria-label="種類" value={kind} onChange={(e) => setKind(e.target.value)}><option value="">すべての種類</option><option value="inquiry">お問い合わせ</option><option value="feedback">ご意見</option></select>
        <select aria-label="状態" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">すべての状態</option>{STATUSES.map((s) => <option key={s} value={s}>{STATUS_JA[s]}</option>)}</select>
        <input aria-label="件名・受付番号で検索" placeholder="件名・受付番号で検索" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {rows.length === 0 ? <Notice tone="empty">該当するお問い合わせはありません。</Notice> : (
        <table className="staff-table">
          <thead><tr><th>受付番号</th><th>種類</th><th>件名</th><th>状態</th><th>配信</th><th>受付日時</th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.id}>
              <td><button type="button" className="linklike" onClick={() => void show(r.id)}>{r.display_id}</button></td>
              <td>{r.kind === 'inquiry' ? 'お問い合わせ' : 'ご意見'}</td><td>{r.subject}</td><td>{STATUS_JA[r.status]}</td>
              <td className="small">{r.delivery ? Object.entries(r.delivery).map(([k, v]) => `${k === 'rasco_to' ? '宛先' : 'CC'}: ${DELIVERY_JA[v] ?? v}`).join(' / ') : '—'}</td>
              <td className="small">{fmt(r.created_at)}</td>
            </tr>))}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** Manual reply: opens the staff member's own mail app (nothing is sent by the site). Address is server-validated. */
function ReplyByMail({ to, ticket, subject }: { to: string; ticket: string; subject: string }) {
  const [copied, setCopied] = useState(false);
  const href = `mailto:${encodeURIComponent(to).replace(/%40/g, '@')}?subject=${encodeURIComponent(`Re: [TEAM RASCO] ${ticket} ${subject}`)}`;
  return (
    <div className="row">
      <a className="btn" href={href}>メールで返信（メールアプリが開きます）</a>
      <button type="button" className="btn" onClick={() => { void navigator.clipboard?.writeText(to).then(() => setCopied(true)); }}>アドレスをコピー</button>
      {copied && <span role="status" className="muted small">コピーしました</span>}
      <span className="muted small">返信したら状態を「返信済み」にしてください。</span>
    </div>
  );
}
