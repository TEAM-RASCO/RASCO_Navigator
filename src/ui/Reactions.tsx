// Reaction buttons + view count for a news article or a blog post (Q144 / Q306 / Q307).
import { useFeature } from '../services/features';
import { useEffect, useMemo, useState } from 'react';
import { usePrefs } from '../app/prefs';
import { isOffline, publicClient, supabaseConfigured } from '../services/supabase';
import { countView, getReactions, REACTIONS, setReaction, type Reaction, type ReactionKind, type ReactionSummary } from '../services/reactions';
import type { VoteClient } from '../services/votes';

const EMOJI: Record<Reaction, string> = { like: '👍', cheer: '📣', excited: '🎉', wow: '😮' };

export function Reactions({ kind, id, path, classic = false }: { kind: ReactionKind; id: string; path: string; classic?: boolean }) {
  const { t } = usePrefs();
  const client = useMemo(() => (supabaseConfigured ? () => publicClient() as unknown as Promise<VoteClient> : null), []);
  const rOn = useFeature('reactions').enabled, vOn = useFeature('views').enabled;
  const [sum, setSum] = useState<ReactionSummary | null>(null);
  const [views, setViews] = useState<number | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!client) return;
    let on = true;
    if (rOn) void getReactions(client, kind, id, isOffline).then((r) => { if (on && r.ok) setSum(r.summary); });
    else setSum(null);
    if (vOn) void countView(client, path, isOffline).then((n) => { if (on) setViews(n); });
    else setViews(null);
    return () => { on = false; };
  }, [client, kind, id, path, rOn, vOn]);
  if (!client) return null;
  const toggle = async (r: Reaction) => {
    if (!sum || busy) return;
    const on = !sum.mine.includes(r);
    setBusy(true); setMsg(null);
    const res = await setReaction(client, kind, id, r, on, isOffline);
    setBusy(false);
    if (res.ok) setSum(res.summary);
    else setMsg(t(res.reason === 'unavailable' ? 'react.unavailable' : res.reason === 'offline' ? 'react.offline' : res.reason === 'limited' ? 'react.limited' : 'react.error'));
  };
  return (
    <div className={classic ? 'bl-reactions' : 'reactions'} role="group" aria-label={t('react.label')}>
      {sum && REACTIONS.map((r) => (
        <button key={r} type="button" className={classic ? undefined : 'btn-mini'} aria-pressed={sum.mine.includes(r)} disabled={busy} onClick={() => void toggle(r)} title={t(`react.${r}`)}>
          <span aria-hidden="true">{EMOJI[r]}</span> {t(`react.${r}`)} <span className="react-n">{sum.counts[r].toLocaleString()}</span>
        </button>
      ))}
      {views !== null && <span className="muted small react-views">{t('react.views').replace('{n}', views.toLocaleString())}</span>}
      {msg && <span role="status" className="muted small">{msg}</span>}
    </div>
  );
}
