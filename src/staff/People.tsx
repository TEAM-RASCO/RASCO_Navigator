// Staff directory & invitations, own public profile, Discord links, audit log.
import { Fragment, useCallback, useEffect, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DISCORD_INVITE_RE, SITE } from '../config/site';
import { authors, gamesSorted } from '../content';
import { ProfilePicture } from '../pages/Info';
import { removeFile } from '../services/files';
import { fetchLiveProfiles, type ProfileLink } from '../services/profiles';
import { SiteLinksForm } from './Entries';
import { PictureField } from './Pictures';
import { functionsUrl } from '../services/supabase';
import { Notice } from '../ui/common';
import { errText, fmt, ROLE_JA, ROLES, type Role, type StaffContext } from './shared';

const STATUS_JA: Record<string, string> = { INVITED: '招待中', ACTIVE: '有効', SUSPENDED: '一時停止', DEACTIVATED: '無効化' };
interface Member { user_id: string; author_id: string; staff_code: string | null; display_name: string; role: Role; status: string; invited_at: string; joined_at: string | null; published_count: number; avatar_path?: string | null; site_id?: string | null }

export function StaffTab({ client, ctx }: { client: SupabaseClient; ctx: StaffContext }) {
  const manage = ctx.capabilities.includes('staff.manage');
  const privileged = ctx.capabilities.includes('staff.manage_privileged');
  const [rows, setRows] = useState<Member[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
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
        <thead><tr><th>名前</th><th>スタッフ番号</th><th>役割</th><th>状態</th><th>招待日 / 参加日</th><th>公開記事</th><th></th></tr></thead>
        <tbody>{rows.map((m) => {
          const locked = !manage || m.user_id === undefined || ((m.role === 'OWNER' || m.role === 'CO_FOUNDER') && !privileged);
          return (
            <Fragment key={m.user_id}><tr>
              <td><span className="writer"><ProfilePicture path={m.avatar_path} name={m.display_name} size={28} /><span dir="auto">{m.display_name}</span></span></td><td>{m.staff_code ?? '—'}</td>
              <td>{locked ? ROLE_JA[m.role] : <select aria-label={`${m.display_name} の役割`} value={m.role} onChange={(e) => void setRole(m, e.target.value)}>{roleOptions.concat(roleOptions.includes(m.role) ? [] : [m.role]).map((r) => <option key={r} value={r}>{ROLE_JA[r]}</option>)}</select>}</td>
              <td>{locked ? STATUS_JA[m.status] : <select aria-label={`${m.display_name} の状態`} value={m.status} onChange={(e) => void setStatus(m, e.target.value)}>{['INVITED', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED'].map((s) => <option key={s} value={s} disabled={s === 'INVITED'}>{STATUS_JA[s]}</option>)}</select>}</td>
              <td className="small">{fmt(m.invited_at)} / {fmt(m.joined_at)}</td><td>{m.published_count}</td>
              <td><button type="button" className="btn-mini" aria-expanded={open === m.user_id} aria-label={`${m.display_name} のプロフィール管理`} onClick={() => setOpen(open === m.user_id ? null : m.user_id)}>{locked ? '名前の履歴' : 'プロフィール'}</button></td>
            </tr>
            {open === m.user_id && <tr><td colSpan={7}><MemberProfile client={client} m={m} locked={locked} onDone={(x) => { setMsg(x); void load(); }} /></td></tr>}</Fragment>
          );
        })}</tbody>
      </table>
      <p className="muted small">最後の有効なオーナーは、変更・停止できないようにサーバー側で保護されています。役割の表示名（肩書き）と実際の権限は別に管理されます。</p>
      {manage && <Invite client={client} roles={roleOptions} onDone={() => void load()} />}
    </section>
  );
}

interface NameChange { old_name: string; new_name: string; changed_by: string | null; at: string }
/** earlier display names (Q010) */
function NameHistory({ client, authorId, version }: { client: SupabaseClient; authorId?: string; version?: string }) {
  const [rows, setRows] = useState<NameChange[] | null>(null);
  useEffect(() => { void client.rpc('name_history', authorId ? { p_author_id: authorId } : {}).then(({ data, error }) => setRows(error ? [] : ((data as NameChange[]) ?? []))); }, [client, authorId, version]);
  if (!rows) return null;
  return (
    <details><summary>表示名の履歴（{rows.length}）</summary>
      {rows.length ? <ul className="small">{rows.map((r, i) => <li key={i}>{fmt(r.at)}：<span dir="auto">{r.old_name}</span> → <span dir="auto">{r.new_name}</span>（変更した人：{r.changed_by ?? '—'}）</li>)}</ul> : <p className="muted small">変更はありません。</p>}
    </details>
  );
}
/** staff managers: rename, connect to an author page, take pictures down */
function MemberProfile({ client, m, locked, onDone }: { client: SupabaseClient; m: Member; locked: boolean; onDone: (msg: string) => void }) {
  const [name, setName] = useState(m.display_name); const [site, setSite] = useState(m.site_id ?? '');
  const run = async (p: { p_display_name?: string; p_site_id?: string; p_remove_pictures?: boolean }, done: string) => {
    const { error } = await client.rpc('manage_author', { p_user_id: m.user_id, ...p });
    if (!error) void fetchLiveProfiles(true);
    onDone(error ? errText(error) : done);
  };
  return (
    <div className="member-profile">
      {!locked && (
        <>
          <form className="row" onSubmit={(e) => { e.preventDefault(); void run({ p_display_name: name.trim(), p_site_id: site }, `${name.trim()} のプロフィールを更新しました。`); }}>
            <label>表示名 <input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label>投稿者ページ <select value={site} onChange={(e) => setSite(e.target.value)}><option value="">自動（名前が同じページ、なければスタッフ番号のページ）</option>{authors.authors.filter((a) => a.kind === 'person').map((a) => <option key={a.id} value={a.id}>/authors/{a.id}（{a.displayName}）</option>)}</select></label>
            <button type="submit" className="btn">保存</button>
          </form>
          <p><button type="button" className="btn-mini danger" onClick={() => { if (window.confirm(`${m.display_name} のアイコンとカバー画像を外します。よろしいですか？`)) void run({ p_remove_pictures: true }, '画像を外しました。').then(() => removeFile(client, m.avatar_path)); }}>不適切な画像を外す</button></p>
        </>
      )}
      <NameHistory client={client} authorId={m.author_id} version={m.display_name} />
    </div>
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
  const [links, setLinks] = useState<ProfileLink[]>(ctx.links ?? []);
  const hasLinks = ctx.links !== undefined; // the database knows profile links
  const canRename = ctx.can_rename !== false;
  const [msg, setMsg] = useState<string | null>(null);
  const set = (k: 'display_name' | 'title_label' | 'team' | 'bio' | 'profile_url') => (e: { target: { value: string } }) => setF((o) => ({ ...o, [k]: e.target.value }));
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (f.profile_url && !/^https:\/\/[^\s"<>]+$/.test(f.profile_url)) { setMsg('リンクは https:// で始まる URL にしてください。'); return; }
    const clean = links.map((l) => ({ ...l, label: l.label.trim(), url: l.url.trim() })).filter((l) => l.label || l.url);
    if (clean.some((l) => !l.label || !/^https:\/\/[^\s"<>]+$/.test(l.url))) { setMsg('リンクは、名前と https:// で始まる URL の両方を入れてください。'); return; }
    const { error } = await client.rpc('update_my_profile', { p_display_name: f.display_name.trim(), p_title_label: f.title_label.trim(), p_team: f.team.trim(), p_bio: f.bio.trim(), p_languages: f.languages, p_profile_url: f.profile_url.trim(), p_public_visible: f.public_visible, p_avatar_path: '' });
    const e2 = !error && hasLinks ? (await client.rpc('set_my_links', { p_links: clean })).error : null;
    void fetchLiveProfiles(true);
    setMsg(error || e2 ? errText(error ?? e2) : '保存しました。ブログと投稿者ページには、すぐ反映されます（公開済みのニュース・Wiki は、公開時の名前を保ちます）。'); if (!error) onSaved();
  };
  return (
    <>
    <section className="panel panel-body">
      <h2>プロフィール画像</h2>
      <div className="picture-fields">
        <PictureField client={client} authorId={ctx.author_id} name={ctx.display_name} kind="avatar" path={ctx.avatar_path ?? null} onSaved={onSaved} />
        <PictureField client={client} authorId={ctx.author_id} name={ctx.display_name} kind="cover" path={ctx.cover_path ?? null} onSaved={onSaved} />
      </div>
    </section>
    <form className="panel panel-body support-form" onSubmit={(e) => void save(e)}>
      <h2>公開プロフィール</h2>
      <p className="muted small">ここで設定した内容だけが、ブログや記事の執筆者として公開されます。メールアドレス、本名、ログイン情報は公開されません。スタッフ番号: {ctx.staff_code ?? '—'}・役割: {ROLE_JA[ctx.role]}（役割は自分では変更できません）</p>
      <label htmlFor="pf-name">表示名</label><input id="pf-name" required maxLength={60} value={f.display_name} readOnly={!canRename} aria-describedby="pf-name-h" onChange={set('display_name')} />
      <span id="pf-name-h" className="muted small">{canRename ? 'ブログの名前・記事の投稿者名・投稿者ページに、この名前がそのまま出ます。' : '表示名の変更は、管理者に依頼してください。'}</span>
      <label htmlFor="pf-title">肩書き（公開表示用・権限とは無関係）</label><input id="pf-title" maxLength={60} value={f.title_label} onChange={set('title_label')} />
      <label htmlFor="pf-team">チーム・担当</label><input id="pf-team" maxLength={60} value={f.team} onChange={set('team')} />
      <label htmlFor="pf-bio">自己紹介</label><textarea id="pf-bio" rows={3} maxLength={600} value={f.bio} onChange={set('bio')} />
      <label htmlFor="pf-url">プロフィールリンク（https://）</label><input id="pf-url" type="url" value={f.profile_url} onChange={set('profile_url')} />
      <fieldset><legend>対応言語</legend>{['ja', 'en', 'ru', 'ko', 'fr', 'ar'].map((l) => <label key={l} className="check"><input type="checkbox" checked={f.languages.includes(l)} onChange={(e) => setF((o) => ({ ...o, languages: e.target.checked ? [...o.languages, l] : o.languages.filter((x) => x !== l) }))} /> {l}</label>)}</fieldset>
      {hasLinks && (
        <fieldset className="profile-links"><legend>リンク（6 個まで・投稿者ページに表示）</legend>
          {links.map((l, i) => { const put = (p: Partial<ProfileLink>) => setLinks((o) => o.map((x, j) => (j === i ? { ...x, ...p } : x))); return (
            <div key={i} className="row">
              <input aria-label={`リンク ${i + 1} の名前`} placeholder="YouTube など" maxLength={40} value={l.label} onChange={(e) => put({ label: e.target.value })} />
              <input aria-label={`リンク ${i + 1} の URL`} type="url" placeholder="https://…" maxLength={300} value={l.url} onChange={(e) => put({ url: e.target.value })} />
              <select aria-label={`リンク ${i + 1} の種類`} value={l.kind ?? 'site'} onChange={(e) => put({ kind: e.target.value as 'sns' | 'site' })}><option value="site">サイト</option><option value="sns">SNS</option></select>
              <button type="button" className="btn-mini" aria-label={`リンク ${i + 1} を削除`} onClick={() => setLinks((o) => o.filter((_, j) => j !== i))}>×</button>
            </div>
          ); })}
          {links.length < 6 && <button type="button" className="btn-mini" onClick={() => setLinks((o) => [...o, { label: '', url: '', kind: 'site' }])}>＋ リンクを追加</button>}
        </fieldset>
      )}
      <label className="check"><input type="checkbox" checked={f.public_visible} onChange={(e) => setF((o) => ({ ...o, public_visible: e.target.checked }))} /> 名前を公開する（オフにすると「TEAM RASCO」と表示）</label>
      <p className="muted small">自己紹介・肩書き・リンク・画像は、投稿者ページ（/authors）にも表示されます。</p>
      <button className="btn" type="submit">保存</button>
      {msg && <p role="status">{msg}</p>}
      <NameHistory client={client} version={ctx.display_name} />
    </form>
    </>
  );
}

export function CommunityTab({ client }: { client: SupabaseClient }) {
  const keys = [{ key: 'team', label: 'TEAM RASCO 全体' }, ...gamesSorted().map((g) => ({ key: `game:${g.id}`, label: g.name }))];
  const [vals, setVals] = useState<Record<string, { url: string; published: boolean }>>({});
  const [closed, setClosed] = useState<string[] | null>(null); // null = the database does not know this state yet
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await client.rpc('community_links_all');
    if (error) { setMsg(errText(error)); return; }
    const v: Record<string, { url: string; published: boolean }> = {};
    for (const r of (data as { key: string; url: string; published: boolean }[]) ?? []) v[r.key] = { url: r.url, published: r.published };
    setVals(v);
    const c = await client.from('public_closed_links').select('key');
    setClosed(c.error ? null : ((c.data as { key: string }[]) ?? []).map((x) => x.key));
  }, [client]);
  useEffect(() => { void load(); }, [load]);
  const save = async (key: string) => {
    const v = vals[key] ?? { url: '', published: false };
    if (v.url && !DISCORD_INVITE_RE.test(v.url.trim())) { setMsg('Discord の招待リンク（https://discord.gg/… または https://discord.com/invite/…）だけ登録できます。'); return; }
    const { error } = await client.rpc('set_community_link', { p_key: key, p_url: v.url.trim(), p_published: v.published });
    setMsg(error ? errText(error) : '保存しました。'); void load();
  };
  const setClosedState = async (key: string, label: string, on: boolean) => {
    if (on && !window.confirm(`${label} の Discord を「閉鎖済み」と表示します。公開中のリンクは外れます。よろしいですか？`)) return;
    const { error } = await client.rpc('set_community_closed', { p_key: key, p_closed: on });
    setMsg(error ? errText(error) : on ? '「閉鎖済み」にしました。' : '「閉鎖済み」を取り消しました。リンクは「公開」にするまで表示されません。'); void load();
  };
  return (
    <section>
      <FeatureSwitches client={client} />
      <SiteLinksForm client={client} />
      <h2>Discord リンク</h2>
      <p className="muted">実在する Discord サーバーの招待リンクだけを登録してください。未登録・非公開のものはサイト上で「準備中」と表示されます。リンクが有効かどうかは自動では確認していません。</p>
      {msg && <p role="status" className="notice">{msg}</p>}
      {keys.map(({ key, label }) => {
        const v = vals[key] ?? { url: '', published: false }; const isClosed = !!closed?.includes(key);
        return (
          <div key={key} className="field">
            <label htmlFor={`cl-${key}`}>{label}</label>
            <div className="row">
              <input id={`cl-${key}`} type="url" placeholder="https://discord.gg/…" value={v.url} onChange={(e) => setVals((o) => ({ ...o, [key]: { ...v, url: e.target.value } }))} />
              <label className="check"><input type="checkbox" checked={v.published} disabled={isClosed} onChange={(e) => setVals((o) => ({ ...o, [key]: { ...v, published: e.target.checked } }))} /> 公開</label>
              <button type="button" className="btn" disabled={isClosed} onClick={() => void save(key)}>保存</button>
              {closed && <button type="button" className="btn-mini" onClick={() => void setClosedState(key, label, !isClosed)}>{isClosed ? '閉鎖を取り消す' : '閉鎖済みにする'}</button>}
              {isClosed && <span className="badge badge-closed">閉鎖済み</span>}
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
      {!rows.length && !msg && <p className="muted small">データベースの更新を適用すると使えます（docs/SUPABASE.md）。</p>}
    </section>
  );
}
