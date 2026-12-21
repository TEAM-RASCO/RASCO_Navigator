// Q288: publishing failures are shown in the staff console (the next scheduled run retries automatically).
// Reads the public GitHub Actions API of the site repository: no token, nothing written.
import { useEffect, useState } from 'react';
import { SITE } from '../config/site';
import { fmt } from './shared';
import { Notice } from '../ui/common';

interface Run { id: number; name: string; status: string; conclusion: string | null; html_url: string; created_at: string; event: string }
export const REPO = SITE.admin.repo ?? 'TEAM-RASCO/RASCO_Navigator';

/** latest run per workflow name, newest first */
export function latestPerWorkflow(runs: Run[]): Run[] {
  const seen = new Set<string>(); const out: Run[] = [];
  for (const r of [...runs].sort((a, b) => b.created_at.localeCompare(a.created_at))) if (!seen.has(r.name)) { seen.add(r.name); out.push(r); }
  return out;
}

export function DeployStatus() {
  const [runs, setRuns] = useState<Run[] | null>(null);
  useEffect(() => {
    let on = true;
    void fetch(`https://api.github.com/repos/${REPO}/actions/runs?branch=main&per_page=30`, { headers: { accept: 'application/vnd.github+json' } })
      .then((r) => (r.ok ? r.json() : null)).then((j: { workflow_runs?: Run[] } | null) => { if (on && j?.workflow_runs) setRuns(latestPerWorkflow(j.workflow_runs)); })
      .catch(() => { /* offline / rate limited: show nothing */ });
    return () => { on = false; };
  }, []);
  if (!runs) return null;
  const failed = runs.filter((r) => r.status === 'completed' && r.conclusion === 'failure');
  return (
    <div className="deploy-status">
      {failed.length > 0 && (
        <Notice tone="warn">
          公開処理が失敗しています：{failed.map((r, i) => <span key={r.id}>{i ? '、' : ''}<a href={r.html_url} target="_blank" rel="noopener noreferrer">{r.name}</a>（{fmt(r.created_at)}）</span>)}。
          次の定期実行で自動的に再試行されます。続く場合はリンク先の記録を確認してください。
        </Notice>
      )}
      <details className="small"><summary>公開処理の状況（{failed.length ? `失敗 ${failed.length} 件` : 'すべて正常'}）</summary>
        <ul>{runs.map((r) => <li key={r.id}><a href={r.html_url} target="_blank" rel="noopener noreferrer">{r.name}</a>：{r.status !== 'completed' ? '実行中' : r.conclusion === 'success' ? '成功' : r.conclusion === 'failure' ? '失敗' : r.conclusion ?? '—'}・{fmt(r.created_at)}</li>)}</ul>
      </details>
    </div>
  );
}
