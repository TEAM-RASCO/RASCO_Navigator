import { useFeature } from '../services/features';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePrefs } from '../app/prefs';
import { playSound } from '../app/sound';
import { SITE } from '../config/site';
import { isOffline, publicClient, supabaseConfigured } from '../services/supabase';
import { createVoteAdapter, type VoteChoice, type VoteClient, type VoteSummary } from '../services/votes';
import { Notice, Panel } from './common';

type State = 'loading' | 'ready' | 'busy' | 'saved' | 'error' | 'offline' | 'unavailable';

export function InterestVote({ gameId }: { gameId: string }) {
  const { t, prefs } = usePrefs();
  const adapter = useMemo(() => createVoteAdapter(
    SITE.votes.apiBase,
    supabaseConfigured ? () => publicClient() as unknown as Promise<VoteClient> : null,
    isOffline,
  ), []);
  const feature = useFeature('votes');
  const [summary, setSummary] = useState<VoteSummary | null>(null);
  const [state, setState] = useState<State>(adapter.available ? 'loading' : 'unavailable');

  const load = useCallback(async (alive: () => boolean = () => true) => {
    if (!adapter.available) return;
    setState('loading');
    const r = await adapter.get(gameId);
    if (!alive()) return;
    if (r.ok) { setSummary(r.summary); setState('ready'); } else setState(r.reason);
  }, [adapter, gameId]);

  useEffect(() => {
    let alive = true;
    void load(() => alive);
    const online = () => { void load(() => alive); };
    window.addEventListener('online', online);
    return () => { alive = false; window.removeEventListener('online', online); };
  }, [load]);

  const choose = async (c: VoteChoice) => {
    if (!adapter.available) return;
    setState('busy');
    const r = await adapter.set(gameId, summary?.mine === c ? null : c);
    if (r.ok) { setSummary(r.summary); setState('saved'); playSound('click', prefs.sound, prefs.volume); } else setState(r.reason);
  };
  const disabled = !adapter.available || state === 'busy' || state === 'loading' || state === 'offline' || state === 'unavailable';
  const zero = summary && summary.normal === 0 && summary.strong === 0;
  if (!feature.enabled) return <Panel title={t('vote.title')} id={`vote-${gameId}`} className="vote"><Notice>{t('feature.stopped')}{feature.reason ? `（${feature.reason}）` : ''}</Notice></Panel>;
  return (
    <Panel title={t('vote.title')} id={`vote-${gameId}`} className="vote">
      <div className="vote-buttons" role="group" aria-label={t('vote.title')} aria-busy={state === 'loading' || state === 'busy'}>
        {(['normal', 'strong'] as const).map((c) => (
          <button key={c} type="button" className={`btn vote-${c}`} disabled={disabled} aria-pressed={summary?.mine === c} onClick={() => void choose(c)}>
            {t(c === 'normal' ? 'vote.normal' : 'vote.strong')}
            {summary && <span className="vote-count"> {summary[c]} {t('vote.count')}</span>}
          </button>
        ))}
      </div>
      {state === 'unavailable' && <Notice tone="warn">{t('vote.unavailable')}</Notice>}
      {state === 'loading' && <p className="muted" role="status">{t('vote.loading')}</p>}
      {state === 'offline' && <p role="status">{t('vote.offline')}</p>}
      {state === 'ready' && zero && <p className="muted">{t('vote.zero')}</p>}
      {state === 'saved' && <p role="status">{t('vote.saved')}</p>}
      {state === 'error' && <p role="alert">{t('vote.error')} <button type="button" className="btn" onClick={() => void load()}>{t('vote.retry')}</button></p>}
      <p className="muted small">{t('vote.note')}</p>
      {supabaseConfigured && <p className="muted small">{t('vote.identityNote')}</p>}
    </Panel>
  );
}
