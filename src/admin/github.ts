// Minimal GitHub REST client for the admin mode. Every save becomes ONE commit on a new branch plus a pull request,
// so nothing reaches main without review. The token is the editor's own (never shared, never bundled) and is kept
// only in sessionStorage of the admin tab.

export interface RepoRef { owner: string; repo: string; base: string }
export interface FileChange { path: string; /** base64 content; null = delete the file */ base64: string | null }
export interface SaveResult { branch: string; prUrl: string; prNumber: number; commitSha: string }

export function parseRepo(v: string | null | undefined, base = 'main'): RepoRef | null {
  const t = (v ?? '').trim().replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/+$/, '');
  const m = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/.exec(t);
  return m ? { owner: m[1], repo: m[2], base: base || 'main' } : null;
}

export const utf8ToBase64 = (s: string) => { const b = new TextEncoder().encode(s); let bin = ''; for (const x of b) bin += String.fromCharCode(x); return btoa(bin); };

export class GitHubError extends Error { constructor(public status: number, msg: string) { super(msg); } }

export class GitHubClient {
  constructor(private token: string, private ref: RepoRef, private fetchImpl: typeof fetch = (...a) => fetch(...a)) {}

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const r = await this.fetchImpl(`https://api.github.com${path}`, {
      method,
      headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${this.token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!r.ok) {
      let msg = `${r.status}`;
      try { msg = `${r.status} ${((await r.json()) as { message?: string }).message ?? ''}`; } catch { /* ignore */ }
      throw new GitHubError(r.status, msg);
    }
    return (r.status === 204 ? null : await r.json()) as T;
  }
  private get repoPath() { return `/repos/${encodeURIComponent(this.ref.owner)}/${encodeURIComponent(this.ref.repo)}`; }

  user() { return this.call<{ login: string }>('GET', '/user'); }
  async canPush(): Promise<boolean> {
    const r = await this.call<{ permissions?: { push?: boolean } }>('GET', this.repoPath);
    return !!r.permissions?.push;
  }
  /** current text of a file on the base branch (to start editing from the latest version) */
  async readText(path: string): Promise<string | null> {
    try {
      const r = await this.call<{ content: string; encoding: string }>('GET', `${this.repoPath}/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(this.ref.base)}`);
      const bin = atob(r.content.replace(/\n/g, ''));
      return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
    } catch (e) { if (e instanceof GitHubError && e.status === 404) return null; throw e; }
  }

  /** blobs → tree → commit → branch → pull request */
  async saveAsPullRequest(files: FileChange[], title: string, body: string, branchHint = 'admin'): Promise<SaveResult> {
    if (!files.length) throw new Error('no changes');
    const base = await this.call<{ object: { sha: string } }>('GET', `${this.repoPath}/git/ref/heads/${encodeURIComponent(this.ref.base)}`);
    const baseCommit = await this.call<{ tree: { sha: string } }>('GET', `${this.repoPath}/git/commits/${base.object.sha}`);
    const tree: Array<{ path: string; mode: string; type: string; sha: string | null }> = [];
    for (const f of files) {
      if (f.base64 === null) { tree.push({ path: f.path, mode: '100644', type: 'blob', sha: null }); continue; }
      const blob = await this.call<{ sha: string }>('POST', `${this.repoPath}/git/blobs`, { content: f.base64, encoding: 'base64' });
      tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    const newTree = await this.call<{ sha: string }>('POST', `${this.repoPath}/git/trees`, { base_tree: baseCommit.tree.sha, tree });
    const commit = await this.call<{ sha: string }>('POST', `${this.repoPath}/git/commits`, { message: title, tree: newTree.sha, parents: [base.object.sha] });
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*/, '').replace('T', '-');
    const branch = `${branchHint.replace(/[^a-z0-9-]/gi, '-').toLowerCase()}/${stamp}`;
    await this.call('POST', `${this.repoPath}/git/refs`, { ref: `refs/heads/${branch}`, sha: commit.sha });
    const pr = await this.call<{ html_url: string; number: number }>('POST', `${this.repoPath}/pulls`, { title, head: branch, base: this.ref.base, body });
    return { branch, prUrl: pr.html_url, prNumber: pr.number, commitSha: commit.sha };
  }

  // ---------- RASCO Approval Center (REV.05 Q173–Q182) ----------
  /** open pull requests created by the admin editor (branches admin/…) */
  async listAdminPulls(): Promise<PullSummary[]> {
    const r = await this.call<PullSummary[]>('GET', `${this.repoPath}/pulls?state=open&base=${encodeURIComponent(this.ref.base)}&per_page=50`);
    return r.filter((p) => p.head.ref.startsWith('admin/'));
  }
  async pullFiles(n: number) { return this.call<{ filename: string; status: string; additions: number; deletions: number; patch?: string }[]>('GET', `${this.repoPath}/pulls/${n}/files?per_page=100`); }
  /** combined CI result for a commit: success | failure | pending | none */
  async checks(sha: string): Promise<'success' | 'failure' | 'pending' | 'none'> {
    const r = await this.call<{ total_count: number; check_runs: { status: string; conclusion: string | null }[] }>('GET', `${this.repoPath}/commits/${sha}/check-runs?per_page=50`);
    return summarizeChecks(r.check_runs, r.total_count);
  }
  comment(n: number, body: string) { return this.call('POST', `${this.repoPath}/issues/${n}/comments`, { body }); }
  /** merge only if the head is still the approved commit (approval is pinned to a commit hash, Q285) */
  merge(n: number, sha: string, title: string) { return this.call('PUT', `${this.repoPath}/pulls/${n}/merge`, { sha, merge_method: 'merge', commit_title: title }); }
  close(n: number) { return this.call('PATCH', `${this.repoPath}/pulls/${n}`, { state: 'closed' }); }
}

export interface PullSummary { number: number; title: string; html_url: string; user: { login: string }; head: { ref: string; sha: string }; created_at: string; body: string | null }

export function summarizeChecks(runs: { status: string; conclusion: string | null }[], total: number): 'success' | 'failure' | 'pending' | 'none' {
  if (!total || !runs.length) return 'none';
  if (runs.some((c) => c.status !== 'completed')) return 'pending';
  if (runs.some((c) => c.conclusion && !['success', 'neutral', 'skipped'].includes(c.conclusion))) return 'failure';
  return 'success';
}

export type AdminRole = 'founder' | 'approver' | 'editor' | 'denied';
/** 08 §2 / Q174 / Q181: role of a GitHub login in the PAT flow. An empty allowlist means "not configured" (editor only, warned). */
export function roleOfLogin(login: string, cfg: { allowedLogins: readonly string[]; founderLogin: string | null; approverLogins: readonly string[] }): AdminRole {
  const l = login.toLowerCase();
  if (cfg.founderLogin && l === cfg.founderLogin) return 'founder';
  if (cfg.allowedLogins.length && !cfg.allowedLogins.includes(l)) return 'denied';
  if (cfg.approverLogins.includes(l)) return 'approver';
  return cfg.allowedLogins.length ? 'editor' : 'editor';
}
/** Approval rules: founder may approve anything incl. own (Q175); approvers may approve others' requests (Q174);
 *  CI must pass for every merge, emergency included (08 §6 — security checks are never skipped). */
export function canApprove(role: AdminRole, login: string, pr: { user: { login: string } }, ci: string, emergency = false): { ok: boolean; reason?: string } {
  if (ci !== 'success') return { ok: false, reason: 'ci' };
  if (emergency) return role === 'founder' ? { ok: true } : { ok: false, reason: 'founder-only' };
  if (role === 'founder') return { ok: true };
  if (role === 'approver') return pr.user.login.toLowerCase() === login.toLowerCase() ? { ok: false, reason: 'self' } : { ok: true };
  return { ok: false, reason: 'role' };
}

