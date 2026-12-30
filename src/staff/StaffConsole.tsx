// Staff console (/admin) — invitation-only Supabase accounts. The UI only reflects capabilities reported by the server;
// every action is re-checked by the database (RLS + SECURITY DEFINER functions). Internal tool: Japanese only.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { BASE } from '../config/build';
import { staffClient, staffSignOut } from '../services/supabase';
import { Notice, useTitle } from '../ui/common';
import { Link } from '../app/router';
import { ArticlesTab } from './Articles';
import { SupportTab } from './Support';
import { BlogTab } from './Blog';
import { DeployStatus } from './DeployStatus';
import { EntriesTab } from './Entries';
import { MediaTab } from './Media';
import { UiTextsTab } from './UiTexts';
import { AuditTab, CommunityTab, ProfileTab, StaffTab } from './People';
import { errText, ROLE_JA, type StaffContext } from './shared';

// Invitation / password-reset links arrive with "#…type=invite|recovery" in the URL; remember which one before the
// client consumes the fragment.
const LINK_TYPE = (() => { const m = /[#&]type=(invite|recovery)\b/.exec(typeof window !== 'undefined' ? window.location.hash : ''); return m ? m[1] : null; })();
const redirectUrl = () => `${window.location.origin}${BASE}admin`;

type Tab = 'articles' | 'support' | 'staff' | 'profile' | 'community' | 'audit' | 'blog' | 'media' | 'entries' | 'texts';

export function StaffConsole() {
  useTitle('スタッフ管理画面');
  useEffect(() => {
    const m = document.createElement('meta'); m.name = 'robots'; m.content = 'noindex, nofollow'; document.head.append(m);
    return () => m.remove();
  }, []);
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [needPassword, setNeedPassword] = useState<'invite' | 'recovery' | null>(LINK_TYPE as 'invite' | 'recovery' | null);
  const [ctx, setCtx] = useState<StaffContext | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>('articles');
  // Q006: business UI (dense, neutral, no decoration) or the site's normal theme; remembered in this browser
  const [work, setWorkState] = useState(() => { try { return localStorage.getItem('rasco-admin-ui') !== 'theme'; } catch { return true; } });
  const setWork = (v: boolean) => { setWorkState(v); try { localStorage.setItem('rasco-admin-ui', v ? 'work' : 'theme'); } catch { /* ignore */ } };
  const [err, setErr] = useState<string | null>(null);

  const refresh = useCallback(async (c: SupabaseClient) => {
    const { data: s } = await c.auth.getSession();
    const ok = !!s.session && !(s.session.user as { is_anonymous?: boolean }).is_anonymous;
    setSignedIn(ok);
    if (!ok) { setCtx(undefined); return; }
    const { data, error } = await c.rpc('my_staff_context');
    if (error) { setErr(errText(error)); setCtx(null); return; }
    setCtx((data as StaffContext | null) ?? null);
  }, []);

  useEffect(() => {
    let alive = true;
    void staffClient()!.then((c) => {
      if (!alive) return;
      setClient(c);
      c.auth.onAuthStateChange((ev) => {
        if (ev === 'PASSWORD_RECOVERY') setNeedPassword('recovery');
        if (ev === 'SIGNED_OUT' || ev === 'SIGNED_IN' || ev === 'MFA_CHALLENGE_VERIFIED' || ev === 'TOKEN_REFRESHED') setTimeout(() => void refresh(c), 0);
      });
      void refresh(c);
    });
    return () => { alive = false; };
  }, [refresh]);

  const signOut = async () => { await staffSignOut(); setSignedIn(false); setCtx(undefined); setNeedPassword(null); };

  if (!client || signedIn === null) return <div className="page admin"><p className="loading" role="status">読み込み中…</p></div>;

  return (
    <div className={`page admin${work ? ' admin-work' : ''}`}>
      <header className="page-header">
        <h1>スタッフ管理画面</h1>
        <p className="seg" role="group" aria-label="表示">
          <button type="button" className="btn-mini" aria-pressed={work} onClick={() => setWork(true)}>業務用表示</button>
          <button type="button" className="btn-mini" aria-pressed={!work} onClick={() => setWork(false)}>通常テーマ</button>
        </p>
        <p className="lead">TEAM RASCO スタッフ専用です。アカウントは招待制で、一般の閲覧者は登録できません。</p>
        {signedIn && <p className="row"><span className="muted small">{ctx?.display_name ?? ''}{ctx ? `（${ROLE_JA[ctx.role]}）` : ''}</span><button type="button" className="btn" onClick={() => void signOut()}>サインアウト</button></p>}
      </header>
      {err && <Notice tone="warn">{err}</Notice>}
      {!signedIn && <SignIn client={client} />}
      {signedIn && needPassword && <SetPassword client={client} kind={needPassword} onDone={() => { setNeedPassword(null); void refresh(client); }} />}
      {signedIn && !needPassword && ctx === null && <Notice tone="warn">このアカウントはスタッフとして登録されていません。招待を受けたメールアドレスでサインインしてください。</Notice>}
      {signedIn && !needPassword && ctx && <Gate client={client} ctx={ctx} onChange={() => void refresh(client)} tab={tab} setTab={setTab} />}
      <p className="muted small">GitHub 経由の旧編集画面: <Link to="/admin/github">/admin/github</Link></p>
    </div>
  );
}


function Gate({ client, ctx, onChange, tab, setTab }: { client: SupabaseClient; ctx: StaffContext; onChange: () => void; tab: Tab; setTab: (t: Tab) => void }) {
  if (ctx.status === 'INVITED') return <AcceptInvite client={client} onDone={onChange} />;
  if (ctx.status !== 'ACTIVE') return <Notice tone="warn">このアカウントは現在利用できません（{ctx.status === 'SUSPENDED' ? '一時停止中' : '無効化済み'}）。オーナーにお問い合わせください。</Notice>;
  if (ctx.mfa_required && ctx.aal !== 'aal2') return <Mfa client={client} onDone={onChange} />;
  const can = (c: string) => ctx.capabilities.includes(c);
  const tabs: [Tab, string, boolean][] = [
    ['articles', '記事・Wiki', can('content.edit') || can('content.review') || can('translation.edit')],
    ['blog', 'ブログ', can('content.edit')],
    ['media', '画像・資料', can('content.edit')],
    ['entries', '稼働状況・告知', can('content.publish')],
    ['texts', '画面の文言', can('translation.edit')],
    ['support', 'お問い合わせ', can('support.read')],
    ['staff', 'スタッフ', can('staff.read')],
    ['community', 'サイト設定', can('config.manage')],
    ['audit', '操作履歴', can('audit.read')],
    ['profile', '自分のプロフィール', true],
  ];
  const visible = tabs.filter((t) => t[2]);
  const current = visible.some((t) => t[0] === tab) ? tab : visible[0][0];
  return (
    <>
      <DeployStatus />
      <div className="admin-tabs" role="tablist" aria-label="管理メニュー">
        {visible.map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={current === k} className={`admin-tab${current === k ? ' on' : ''}`} onClick={() => setTab(k)}>{label}</button>)}
      </div>
      <div role="tabpanel">
        {current === 'articles' && <ArticlesTab client={client} ctx={ctx} />}
        {current === 'blog' && <BlogTab client={client} ctx={ctx} />}
        {current === 'media' && <MediaTab client={client} ctx={ctx} />}
        {current === 'entries' && <EntriesTab client={client} ctx={ctx} />}
        {current === 'texts' && <UiTextsTab client={client} />}
        {current === 'support' && <SupportTab client={client} ctx={ctx} />}
        {current === 'staff' && <StaffTab client={client} ctx={ctx} />}
        {current === 'community' && <CommunityTab client={client} />}
        {current === 'audit' && <AuditTab client={client} />}
        {current === 'profile' && <ProfileTab client={client} ctx={ctx} onSaved={onChange} />}
      </div>
    </>
  );
}

function SignIn({ client }: { client: SupabaseClient }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setMsg(null);
    const { error } = await client.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) setMsg('サインインできませんでした。メールアドレスとパスワードを確認してください。');
  };
  const reset = async () => {
    if (!email) { setMsg('先にメールアドレスを入力してください。'); return; }
    setBusy(true);
    await client.auth.resetPasswordForEmail(email, { redirectTo: redirectUrl() });
    setBusy(false);
    // same answer whether or not the address exists (no account enumeration)
    setMsg('登録済みのアドレスであれば、パスワード再設定のメールが届きます。');
  };
  return (
    <form className="panel panel-body support-form" onSubmit={(e) => void submit(e)}>
      <h2>サインイン</h2>
      <label htmlFor="st-email">メールアドレス</label>
      <input id="st-email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
      <label htmlFor="st-pass">パスワード</label>
      <input id="st-pass" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      <div className="row"><button className="btn" type="submit" disabled={busy}>サインイン</button><button className="btn" type="button" disabled={busy} onClick={() => void reset()}>パスワードを忘れた</button></div>
      {msg && <p role="status">{msg}</p>}
    </form>
  );
}

function SetPassword({ client, kind, onDone }: { client: SupabaseClient; kind: 'invite' | 'recovery'; onDone: () => void }) {
  const [p1, setP1] = useState(''); const [p2, setP2] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (p1.length < 12) { setMsg('12文字以上にしてください。'); return; }
    if (p1 !== p2) { setMsg('確認用のパスワードが一致しません。'); return; }
    const { error } = await client.auth.updateUser({ password: p1 });
    if (error) { setMsg(errText(error)); return; }
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname);
    onDone();
  };
  return (
    <form className="panel panel-body support-form" onSubmit={(e) => void submit(e)}>
      <h2>{kind === 'invite' ? '招待の受け入れ: パスワードを設定' : 'パスワードの再設定'}</h2>
      <label htmlFor="sp1">新しいパスワード（12文字以上）</label>
      <input id="sp1" type="password" autoComplete="new-password" required value={p1} onChange={(e) => setP1(e.target.value)} />
      <label htmlFor="sp2">確認のためもう一度</label>
      <input id="sp2" type="password" autoComplete="new-password" required value={p2} onChange={(e) => setP2(e.target.value)} />
      <button className="btn" type="submit">保存</button>
      {msg && <p role="alert">{msg}</p>}
    </form>
  );
}

function AcceptInvite({ client, onDone }: { client: SupabaseClient; onDone: () => void }) {
  const [msg, setMsg] = useState<string | null>(null);
  const accept = async () => {
    const { error } = await client.rpc('accept_invitation');
    if (error) setMsg(errText(error)); else onDone();
  };
  return (
    <section className="panel panel-body">
      <h2>招待を受け入れる</h2>
      <p>TEAM RASCO のスタッフとして招待されています。受け入れるとアカウントが有効になります。</p>
      <button className="btn" type="button" onClick={() => void accept()}>受け入れる</button>
      {msg && <p role="alert">{msg}</p>}
    </section>
  );
}

/** TOTP two-step verification (required for owner, co-founder and administrator roles). */
function Mfa({ client, onDone }: { client: SupabaseClient; onDone: () => void }) {
  const [factorId, setFactorId] = useState<string | null>(null);
  const [enroll, setEnroll] = useState<{ qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    void (async () => {
      const { data, error } = await client.auth.mfa.listFactors();
      if (error) { setMsg(errText(error)); return; }
      const verified = data.totp.find((f) => f.status === 'verified');
      if (verified) { setFactorId(verified.id); return; }
      // remove half-finished enrolments, then start a new one
      for (const f of data.all.filter((x) => x.factor_type === 'totp' && x.status !== 'verified')) await client.auth.mfa.unenroll({ factorId: f.id });
      const en = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'RASCO staff' });
      if (en.error) { setMsg(errText(en.error)); return; }
      setFactorId(en.data.id);
      setEnroll({ qr: en.data.totp.qr_code, secret: en.data.totp.secret });
    })();
  }, [client]);
  const verify = async (e: FormEvent) => {
    e.preventDefault();
    if (!factorId) return;
    const { error } = await client.auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
    if (error) setMsg('コードが正しくありません。認証アプリの最新の6桁を入力してください。'); else { setEnroll(null); onDone(); }
  };
  return (
    <form className="panel panel-body support-form" onSubmit={(e) => void verify(e)}>
      <h2>2段階認証</h2>
      {enroll ? (
        <>
          <p>この役割では2段階認証が必要です。認証アプリ（Google Authenticator など）で次のコードを読み取ってください。</p>
          <img className="staff-qr" src={enroll.qr} alt="2段階認証の登録用 QR コード" width={200} height={200} />
          <p className="small">読み取れない場合の手入力キー: <code>{enroll.secret}</code></p>
        </>
      ) : <p>認証アプリに表示されている6桁のコードを入力してください。</p>}
      <label htmlFor="mfa-code">6桁のコード</label>
      <input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required value={code} onChange={(e) => setCode(e.target.value)} />
      <button className="btn" type="submit" disabled={!factorId}>確認</button>
      {msg && <p role="alert">{msg}</p>}
    </form>
  );
}
