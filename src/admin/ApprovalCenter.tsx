import { useCallback, useEffect, useState } from 'react';
import { SITE } from '../config/site';
import { canApprove, GitHubClient, parseRepo, roleOfLogin, type AdminRole, type PullSummary } from './github';

// RASCO Approval Center (REV.05 Q173–Q182, 08 §2). Works on top of the existing PAT → pull request flow:
//  - lists open requests from the admin editor (branches admin/…), with applicant, files, diff and CI state
//  - approve = merge pinned to the reviewed commit hash (if anything changed after review, GitHub refuses and the
//    request must be reviewed again — Q285)
//  - request changes / reject need a reason (Q176), posted as a public PR comment (the repository is public)
//  - emergency publishing: Cartoon only, reason required, recorded as a PR comment; CI must still pass (Q181, 08 §6)
//  - notifications are in this portal only (Q180); no e-mail or push is sent
// Roles come from the GitHub login of the PAT (VITE_ADMIN_GITHUB_LOGINS / VITE_FOUNDER_GITHUB_LOGIN /
// VITE_APPROVER_GITHUB_LOGINS). This is a convenience check in the browser; the real protection is GitHub's own
// repository permission (only the founders' GitHub accounts should have write access) — see docs/ADMIN.md.
const TOKEN_KEY = 'rasco.admin.token';
const REPO_KEY = 'rasco.admin.repo';

type Row = PullSummary & { ci: string; files: { filename: string; status: string; additions: number; deletions: number }[] };

export function ApprovalCenter() {
  const [login, setLogin] = useState('');
  const [role, setRole] = useState<AdminRole | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const client = useCallback(() => {
    const token = sessionStorage.getItem(TOKEN_KEY); const ref = parseRepo(SITE.admin.repo ?? localStorage.getItem(REPO_KEY), SITE.admin.base);
    return token && ref ? new GitHubClient(token, ref) : null;
  }, []);
  const refresh = useCallback(async () => {
    const gh = client();
    if (!gh) { setMsg('先に「GitHub との接続」でトークンを設定してください。'); return; }
    setBusy(true); setMsg('読み込み中…');
    try {
      const u = (await gh.user()).login; setLogin(u);
      const r = roleOfLogin(u, SITE.admin); setRole(r);
      if (r === 'denied') { setRows([]); setMsg(`${u} は許可されたアカウントではありません。`); return; }
      const prs = await gh.listAdminPulls();
      setRows(await Promise.all(prs.map(async (p) => ({ ...p, ci: await gh.checks(p.head.sha).catch(() => 'none'), files: await gh.pullFiles(p.number).catch(() => []) }))));
      setMsg(prs.length ? '' : '承認待ちの申請はありません。');
    } catch (e) { setMsg(`読み込めませんでした：${(e as Error).message}`); } finally { setBusy(false); }
  }, [client]);
  useEffect(() => { void refresh(); }, [refresh]);

  const act = async (pr: Row, kind: 'approve' | 'changes' | 'reject' | 'emergency') => {
    const gh = client(); if (!gh || !role) return;
    if (kind === 'approve' || kind === 'emergency') {
      const chk = canApprove(role, login, pr, pr.ci, kind === 'emergency');
      if (!chk.ok) { setMsg(chk.reason === 'ci' ? 'CI（テスト・ビルド・漏えい検査）が成功していないため承認できません。緊急公開でも省略できません。' : chk.reason === 'self' ? '委任された承認者は自分の申請を承認できません（Cartoon は自己承認できます）。' : chk.reason === 'founder-only' ? '緊急公開は Cartoon だけが行えます。' : 'この操作の権限がありません。'); return; }
    }
    const needReason = kind !== 'approve';
    const reason = needReason ? window.prompt(kind === 'emergency' ? '緊急公開の理由（必須・PR に公開記録されます）' : kind === 'changes' ? '修正してほしい点（必須。記事内の箇所も書いてください）' : '却下の理由（必須）')?.trim() : '';
    if (needReason && !reason) { setMsg('理由が入力されていないため中止しました。'); return; }
    setBusy(true);
    try {
      const stamp = new Date().toISOString();
      if (kind === 'approve' || kind === 'emergency') {
        await gh.comment(pr.number, `${kind === 'emergency' ? '🚨 **緊急公開**' : '✅ **承認**'}（RASCO Approval Center）\n\n- 承認者: ${login}\n- 対象コミット: \`${pr.head.sha}\`\n- 日時: ${stamp}${reason ? `\n- 理由: ${reason}` : ''}`);
        await gh.merge(pr.number, pr.head.sha, `${pr.title} (#${pr.number})`);
        setMsg(`#${pr.number} を公開しました。GitHub Pages の再構築後にサイトへ反映されます。`);
      } else if (kind === 'changes') {
        await gh.comment(pr.number, `✏️ **修正依頼**（RASCO Approval Center）\n\n- 確認者: ${login}\n- 日時: ${stamp}\n\n${reason}`);
        setMsg(`#${pr.number} に修正依頼を送りました。`);
      } else {
        await gh.comment(pr.number, `⛔ **却下**（RASCO Approval Center）\n\n- 確認者: ${login}\n- 日時: ${stamp}\n\n${reason}`);
        await gh.close(pr.number);
        setMsg(`#${pr.number} を却下しました。`);
      }
      await refresh();
    } catch (e) {
      const m = (e as Error).message;
      setMsg(/409|Head branch was modified/i.test(m) ? '承認した後に申請内容が変更されたため公開を止めました。もう一度確認してください。' : `失敗しました：${m}`);
      setBusy(false);
    }
  };

  return (
    <section className="panel">
      <div className="panel-title"><h2>RASCO Approval Center</h2></div>
      <div className="panel-body">
        <p className="muted small">ログイン中: {login || '—'} / 役割: {role === 'founder' ? 'Founder（最終承認・緊急公開）' : role === 'approver' ? '委任された承認者' : role === 'editor' ? '編集者（申請のみ）' : role === 'denied' ? '許可されていません' : '—'}</p>
        {!SITE.admin.allowedLogins.length && <p className="notice notice-warn" role="note">許可アカウント（VITE_ADMIN_GITHUB_LOGINS）が未設定です。Cartoon の GitHub ユーザー名を設定してください。</p>}
        <button type="button" className="btn" disabled={busy} onClick={() => void refresh()}>再読み込み</button>
        {msg && <p role="status">{msg}</p>}
        <ul className="approval-list">
          {rows.map((pr) => (
            <li key={pr.number} className="panel">
              <div className="panel-body">
                <h3><a href={pr.html_url} target="_blank" rel="noopener noreferrer">#{pr.number} {pr.title}</a></h3>
                <p className="small">申請者（操作アカウント）: {pr.user.login} · {new Date(pr.created_at).toLocaleString('ja-JP')} · CI: <strong className={`ci-${pr.ci}`}>{pr.ci === 'success' ? '成功' : pr.ci === 'failure' ? '失敗' : pr.ci === 'pending' ? '実行中' : '未実行'}</strong> · 対象コミット <code>{pr.head.sha.slice(0, 12)}</code></p>
                <details><summary>変更されたファイル（{pr.files.length}）</summary><ul className="small">{pr.files.map((f) => <li key={f.filename}><code>{f.filename}</code> {f.status} +{f.additions} −{f.deletions}</li>)}</ul>
                  <a href={`${pr.html_url}/files`} target="_blank" rel="noopener noreferrer">差分を GitHub で見る</a></details>
                <div className="row">
                  <button type="button" className="btn btn-primary" disabled={busy || role === 'editor'} onClick={() => void act(pr, 'approve')}>承認して公開</button>
                  <button type="button" className="btn" disabled={busy || role === 'editor'} onClick={() => void act(pr, 'changes')}>修正依頼</button>
                  <button type="button" className="btn btn-danger" disabled={busy || role === 'editor'} onClick={() => void act(pr, 'reject')}>却下</button>
                  {role === 'founder' && <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void act(pr, 'emergency')}>緊急公開（記録あり）</button>}
                </div>
              </div>
            </li>
          ))}
        </ul>
        <p className="muted small">承認の記録は公開リポジトリの PR コメントとして残ります（Q182）。公開されて困る内容は書かないでください。</p>
      </div>
    </section>
  );
}
