// Staff directory & invitations, own public profile, Discord links, audit log.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DISCORD_INVITE_RE, SITE } from '../config/site';
import { gamesSorted } from '../content';
import { functionsUrl } from '../services/supabase';
import { Notice } from '../ui/common';
import { errText, fmt, ROLE_JA, ROLES, type Role, type StaffContext } from './shared';

const STATUS_JA: Record<string, string> = { INVITED: '招待中', ACTIVE: '有効', SUSPENDED: '一時停止', DEACTIVATED: '無効化' };
interface Member { user_id: string; author_id: string; staff_code: string | null; display_name: string; role: Role; status: string; invited_at: string; joined_at: string | null; published_count: number }

export function StaffTab({ client, ctx }: { client: SupabaseClient; ctx: StaffContext }) {
  const manage = ctx.capabilities.includes('staff.manage');
  const privileged = ctx.capabilities.includes('staff.manage_privileged');
  const [rows, setRows] = useState<Member[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await client.rpc('staff_directory');
    if (error) setMsg(errText(error)); else setRows((data as Member[]) ?? []);
  }, [client]);
  useEffect(() => { void load(); }, [load]);
  const setRole = async (m: Member, role: string) => {
    const { error } = await client.rpc('set_staff_role', { p_user_id: m.user_id, p_role: role });
    setMsg(error ? errText(error) : `${m.display_name} の役割を「${ROLE_JA[role as Role]}」に変更しました。`); void load();
  };
  const setStatus = async (m: Member, status: string) => {
    const { error } = await client.rpc('set_staff_status', { p_user_id: m.user_id, p_status: status });
    setMsg(error ? errText(error) : `${m.display_name} を「${STATUS_JA[status]}」にしました。`); void load();
  };
  const roleOptions = ROLES.filter((r) => privileged || (r !== 'OWNER' && r !== 'CO_FOUNDER'));
  return (
    <section>
      {msg && <p role="status" className="notice">{msg}</p>}
      <table className="staff-table">
        <thead><tr><th>名前</th><th>スタッフ番号</th><th>役割</th><th>状態</th><th>招待日 / 参加日</th><th>公開記事</th></tr></thead>
        <tbody>{rows.map((m) => {
          const locked = !manage || m.user_id === undefined || ((m.role === 'OWNER' || m.role === 'CO_FOUNDER') && !privileged);
          return (
            <tr key={m.user_id}>
              <td>{m.display_name}</td><td>{m.staff_code ?? '—'}</td>
              <td>{locked ? ROLE_JA[m.role] : <select aria-label={`${m.display_name} の役割`} value={m.role} onChange={(e) => void setRole(m, e.target.value)}>{roleOptions.concat(roleOptions.includes(m.role) ? [] : [m.role]).map((r) => <option key={r} value={r}>{ROLE_JA[r]}</option>)}</select>}</td>
              <td>{locked ? STATUS_JA[m.status] : <select aria-label={`${m.display_name} の状態`} value={m.status} onChange={(e) => void setStatus(m, e.target.value)}>{['INVITED', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED'].map((s) => <option key={s} value={s} disabled={s === 'INVITED'}>{STATUS_JA[s]}</option>)}</select>}</td>
              <td className="small">{fmt(m.invited_at)} / {fmt(m.joined_at)}</td><td>{m.published_count}</td>
            </tr>
          );
        })}</tbody>
      </table>
      <p className="muted small">最後の有効なオーナーは、変更・停止できないようにサーバー側で保護されています。役割の表示名（肩書き）と実際の権限は別に管理されます。</p>
      {manage && <Invite client={client} roles={roleOptions} onDone={() => void load()} />}
    </section>
  );
}

function Invite({ client, roles, onDone }: { client: SupabaseClient; roles: Role[]; onDone: () => void }) {
  const [email, setEmail] = useState(''); const [name, setName] = useState(''); const [role, setRole] = useState<Role>('EDITOR');
  const [msg, setMsg] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    try {
      const { data } = await client.auth.getSession();
      const r = await fetch(functionsUrl('staff-invite'), { method: 'POST', headers: { 'content-type': 'application/json', apikey: SITE.supabase.key ?? '', authorization: `Bearer ${data.session?.access_token ?? ''}` }, body: JSON.stringify({ email: email.trim(), role, display_name: name.trim() }) });
      if (r.ok) { setMsg(`${email} に招待メールを送りました。相手がリンクからパスワードを設定し、受け入れると有効になります。`); setEmail(''); setName(''); onDone(); }
      else setMsg(r.status === 403 ? 'この招待を行う権限がありません。' : r.status === 400 ? '入力内容を確認してください（またはすでに登録済みです）。' : '招待を送れませんでした。');
    } catch { setMsg('通信できませんでした。'); }
    setBusy(false);
  };
  return (
    <form className="panel panel-body support-form" onSubmit={(e) => void submit(e)}>
      <h2>スタッフを招待</h2>
      <p className="muted small">招待されたメールアドレスにだけ登録リンクが届きます。パスワードはこちらで作らず、本人が設定します。</p>
      <label htmlFor="inv-email">メールアドレス</label><input id="inv-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      <label htmlFor="inv-name">表示名（公開される名前）</label><input id="inv-name" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      <label htmlFor="inv-role">役割</label><select id="inv-role" value={role} onChange={(e) => setRole(e.target.value as Role)}>{roles.map((r) => <option key={r} value={r}>{ROLE_JA[r]}</option>)}</select>
      <button className="btn" type="submit" disabled={busy}>招待メールを送る</button>
      {msg && <p role="status">{msg}</p>}
    </form>
  );
}

export function ProfileTab({ client, ctx, onSaved }: { client: SupabaseClient; ctx: StaffContext; onSaved: () => void }) {
  const [f, setF] = useState({ display_name: ctx.display_name, title_label: ctx.title_label ?? '', team: ctx.team ?? '', bio: ctx.bio ?? '', profile_url: ctx.profile_url ?? '', public_visible: ctx.public_visible, languages: ctx.languages ?? [] });
  const [msg, setMsg] = useState<string | null>(null);
  const set = (k: 'display_name' | 'title_label' | 'team' | 'bio' | 'profile_url') => (e: { target: { value: string } }) => setF((o) => ({ ...o, [k]: e.target.value }));
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (f.profile_url && !/^https:\/\/[^\s"<>]+$/.test(f.profile_url)) { setMsg('リンクは https:// で始まる URL にしてください。'); return; }
    const { error } = await client.rpc('update_my_profile', { p_display_name: f.display_name.trim(), p_title_label: f.title_label.trim(), p_team: f.team.trim(), p_bio: f.bio.trim(), p_languages: f.languages, p_profile_url: f.profile_url.trim(), p_public_visible: f.public_visible, p_avatar_path: '' });
    setMsg(error ? errText(error) : '保存しました。これから公開する記事に反映されます（公開済み記事は公開時の表示を保ちます）。'); if (!error) onSaved();
  };
  return (
    <form className="panel panel-body support-form" onSubmit={(e) => void save(e)}>
      <h2>公開プロフィール</h2>
      <p className="muted small">ここで設定した内容だけが記事の執筆者として公開されます。メールアドレス、本名、ログイン情報は公開されません。スタッフ番号: {ctx.staff_code ?? '—'}・役割: {ROLE_JA[ctx.role]}（役割は自分では変更できません）</p>
      <label htmlFor="pf-name">表示名</label><input id="pf-name" required maxLength={60} value={f.display_name} onChange={set('display_name')} />
      <label htmlFor="pf-title">肩書き（公開表示用・権限とは無関係）</label><input id="pf-title" maxLength={60} value={f.title_label} onChange={set('title_label')} />
      <label htmlFor="pf-team">チーム・担当</label><input id="pf-team" maxLength={60} value={f.team} onChange={set('team')} />
      <label htmlFor="pf-bio">自己紹介</label><textarea id="pf-bio" rows={3} maxLength={600} value={f.bio} onChange={set('bio')} />
      <label htmlFor="pf-url">プロフィールリンク（https://）</label><input id="pf-url" type="url" value={f.profile_url} onChange={set('profile_url')} />
      <fieldset><legend>対応言語</legend>{['ja', 'en', 'ru', 'ko', 'fr', 'ar'].map((l) => <label key={l} className="check"><input type="checkbox" checked={f.languages.includes(l)} onChange={(e) => setF((o) => ({ ...o, languages: e.target.checked ? [...o.languages, l] : o.languages.filter((x) => x !== l) }))} /> {l}</label>)}</fieldset>
      <label className="check"><input type="checkbox" checked={f.public_visible} onChange={(e) => setF((o) => ({ ...o, public_visible: e.target.checked }))} /> 名前を公開する（オフにすると「TEAM RASCO」と表示）</label>
      <p className="muted small">ここで保存した自己紹介・肩書き・リンクは、表示名が同じ投稿者ページ（/authors）にも表示されます。アイコン画像は承認済みの画像を authors.json に登録して表示します。</p>
      <button className="btn" type="submit">保存</button>
      {msg && <p role="status">{msg}</p>}
    </form>
  );
}

export function CommunityTab({ client }: { client: SupabaseClient }) {
  const keys = [{ key: 'team', label: 'TEAM RASCO 全体' }, ...gamesSorted().map((g) => ({ key: `game:${g.id}`, label: g.name }))];
  const [vals, setVals] = useState<Record<string, { url: string; published: boolean }>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await client.rpc('community_links_all');
    if (error) { setMsg(errText(error)); return; }
    const v: Record<string, { url: string; published: boolean }> = {};
    for (const r of (data as { key: string; url: string; published: boolean }[]) ?? []) v[r.key] = { url: r.url, published: r.published };
    setVals(v);
  }, [client]);
  useEffect(() => { void load(); }, [load]);
  const save = async (key: string) => {
    const v = vals[key] ?? { url: '', published: false };
    if (v.url && !DISCORD_INVITE_RE.test(v.url.trim())) { setMsg('Discord の招待リンク（https://discord.gg/… または https://discord.com/invite/…）だけ登録できます。'); return; }
    const { error } = await client.rpc('set_community_link', { p_key: key, p_url: v.url.trim(), p_published: v.published });
    setMsg(error ? errText(error) : '保存しました。'); void load();
  };
  return (
    <section>
      <FeatureSwitches client={client} />
      <h2>Discord リンク</h2>
      <p className="muted">実在する Discord サーバーの招待リンクだけを登録してください。未登録・非公開のものはサイト上で「準備中」と表示されます。リンクが有効かどうかは自動では確認していません。</p>
      {msg && <p role="status" className="notice">{msg}</p>}
      {keys.map(({ key, label }) => {
        const v = vals[key] ?? { url: '', published: false };
        return (
          <div key={key} className="field">
            <label htmlFor={`cl-${key}`}>{label}</label>
            <div className="row">
              <input id={`cl-${key}`} type="url" placeholder="https://discord.gg/…" value={v.url} onChange={(e) => setVals((o) => ({ ...o, [key]: { ...v, url: e.target.value } }))} />
              <label className="check"><input type="checkbox" checked={v.published} onChange={(e) => setVals((o) => ({ ...o, [key]: { ...v, published: e.target.checked } }))} /> 公開</label>
              <button type="button" className="btn" onClick={() => void save(key)}>保存</button>
            </div>
          </div>
        );
      })}
    </section>
  );
}

export function AuditTab({ client }: { client: SupabaseClient }) {
  const [rows, setRows] = useState<{ id: number; at: string; actor_id: string | null; action: string; entity: string; entity_id: string | null; meta: Record<string, unknown> }[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { void client.rpc('audit_list', { p_limit: 200 }).then(({ data, error }) => { if (error) setMsg(errText(error)); else setRows((data as typeof rows) ?? []); }); }, [client]);
  return (
    <section>
      {msg && <Notice tone="warn">{msg}</Notice>}
      <table className="staff-table">
        <thead><tr><th>日時</th><th>操作</th><th>対象</th><th>詳細</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id}><td className="small">{fmt(r.at)}</td><td>{r.action}</td><td className="small">{r.entity} {r.entity_id ?? ''}</td><td className="small"><code>{JSON.stringify(r.meta)}</code></td></tr>)}</tbody>
      </table>
      <ViewStats client={client} />
    </section>
  );
}

/** Privacy-first page views (Q306): totals per page only, no visitor data exists to show. */
function ViewStats({ client }: { client: SupabaseClient }) {
  const [days, setDays] = useState(30);
  const [rows, setRows] = useState<{ path: string; views: number }[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { void client.rpc('view_stats', { p_days: days }).then(({ data, error }) => { if (error) { setMsg(errText(error)); setRows([]); } else setRows((data as { path: string; views: number }[]) ?? []); }); }, [client, days]);
  return (
    <details className="view-stats">
      <summary>閲覧数（ページ別・訪問者の情報は保存していません）</summary>
      <label>期間 <select value={days} onChange={(e) => setDays(Number(e.target.value))}>{[7, 30, 90, 365, 3650].map((d) => <option key={d} value={d}>{d === 3650 ? 'すべて' : `${d} 日`}</option>)}</select></label>
      {msg && <Notice tone="warn">{msg}</Notice>}
      {rows && (rows.length ? (
        <table className="staff-table"><thead><tr><th>ページ</th><th>閲覧数</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.path}><td><code>{r.path}</code></td><td>{Number(r.views).toLocaleString()}</td></tr>)}</tbody></table>
      ) : <p className="muted">まだ記録がありません。</p>)}
    </details>
  );
}

const FEATURE_JA: Record<string, string> = { votes: 'ゲームの期待度投票', reactions: '記事・ブログのリアクション', views: '閲覧数の記録・表示', blog: 'ブログ（公開記事の表示）', support: 'お問い合わせ・フィードバックの受付' };
/** Q310: stop one public feature at once (owner / co-founder, audited). */
function FeatureSwitches({ client }: { client: SupabaseClient }) {
  const [rows, setRows] = useState<{ feature: string; enabled: boolean; reason: string | null }[]>([]);
  const [reason, setReason] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await client.from('public_feature_switches').select('feature, enabled, reason');
    if (error) setMsg(errText(error)); else setRows((data as typeof rows) ?? []);
  }, [client]);
  useEffect(() => { void load(); }, [load]);
  const flip = async (f: string, on: boolean) => {
    if (!on && !window.confirm(`「${FEATURE_JA[f] ?? f}」を停止します。よろしいですか？`)) return;
    const { error } = await client.rpc('set_feature_switch', { p_feature: f, p_enabled: on, p_reason: on ? null : (reason[f] ?? '') });
    setMsg(error ? errText(error) : on ? '再開しました。' : '停止しました。'); void load();
  };
  return (
    <section className="panel panel-body">
      <h2>機能の緊急停止</h2>
      <p className="muted small">問題が起きた機能だけを止められます。ほかの機能やサイト全体は動き続けます。操作は履歴に残ります。</p>
      {msg && <p role="status" className="notice">{msg}</p>}
      <table className="staff-table"><thead><tr><th>機能</th><th>状態</th><th>停止の理由（任意・公開）</th><th></th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.feature}><td>{FEATURE_JA[r.feature] ?? r.feature}</td><td>{r.enabled ? '動作中' : <strong>停止中</strong>}{!r.enabled && r.reason ? `（${r.reason}）` : ''}</td>
            <td>{r.enabled && <input maxLength={200} value={reason[r.feature] ?? ''} onChange={(e) => setReason((o) => ({ ...o, [r.feature]: e.target.value }))} placeholder="例：不具合の調査中" />}</td>
            <td>{r.enabled ? <button type="button" className="btn" onClick={() => void flip(r.feature, false)}>停止</button> : <button type="button" className="btn" onClick={() => void flip(r.feature, true)}>再開</button>}</td></tr>
        ))}</tbody></table>
      {!rows.length && !msg && <p className="muted small">データベースの更新（2026-12-21 のマイグレーション）を適用すると使えます。</p>}
    </section>
  );
}
