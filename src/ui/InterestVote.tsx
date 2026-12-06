import { useEffect, useMemo, useState } from 'react';
import { usePrefs } from '../app/prefs';
import { playSound } from '../app/sound';
import { SITE } from '../config/site';
import { createVoteAdapter, type VoteChoice, type VoteSummary } from '../services/votes';
import { Notice, Panel } from './common';

export function InterestVote({ gameId }: { gameId: string }) {
  const { t, prefs } = usePrefs();
  const adapter = useMemo(() => createVoteAdapter(SITE.votes.apiBase), []);
  const [summary, setSummary] = useState<VoteSummary | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'saved' | 'error'>('idle');
  useEffect(() => {
    let alive = true;
    if (adapter.available) void adapter.get(gameId).then((r) => { if (alive && r.ok) setSummary(r.summary); else if (alive) setState('error'); });
    return () => { alive = false; };
  }, [adapter, gameId]);

  const choose = async (c: VoteChoice) => {
    if (!adapter.available) return;
    setState('busy');
    const r = await adapter.set(gameId, summary?.mine === c ? null : c);
    if (r.ok) { setSummary(r.summary); setState('saved'); playSound('click', prefs.sound, prefs.volume); } else setState('error');
  };
  const disabled = !adapter.available || state === 'busy';
  return (
    <Panel title={t('vote.title')} id={`vote-${gameId}`} className="vote">
      <div className="vote-buttons" role="group" aria-label={t('vote.title')}>
        {(['normal', 'strong'] as const).map((c) => (
          <button key={c} type="button" className={`btn vote-${c}`} disabled={disabled} aria-pressed={summary?.mine === c} onClick={() => void choose(c)}>
            {t(c === 'normal' ? 'vote.normal' : 'vote.strong')}
            {summary && <span className="vote-count"> {summary[c]} {t('vote.count')}</span>}
          </button>
        ))}
      </div>
      {!adapter.available && <Notice tone="warn">{t('vote.unavailable')}</Notice>}
      {state === 'saved' && <p role="status">{t('vote.saved')}</p>}
      {state === 'error' && <p role="alert">{t('vote.error')}</p>}
      <p className="muted small">{t('vote.note')}</p>
    </Panel>
  );
}
