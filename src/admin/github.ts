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
}
