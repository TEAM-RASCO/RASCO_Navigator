// Emergency stop per feature (Q310). Read once per page load from the public switch list; anything missing or a
// failed read means "on" — the database refuses writes of a stopped feature on its own.
import { useEffect, useState } from 'react';
import { publicClient, supabaseConfigured } from './supabase';

export const FEATURES = ['votes', 'reactions', 'views', 'blog', 'support'] as const;
export type Feature = (typeof FEATURES)[number];
export interface FeatureState { enabled: boolean; reason: string | null }
type Map = Partial<Record<Feature, FeatureState>>;

let loaded: Promise<Map> | null = null;
export function loadFeatures(): Promise<Map> {
  if (!supabaseConfigured) return Promise.resolve({});
  return (loaded ??= (async () => {
    try {
      const c = await publicClient()!;
      const { data, error } = await c.from('public_feature_switches').select('feature, enabled, reason');
      if (error || !Array.isArray(data)) return {};
      const m: Map = {};
      for (const r of data as { feature: Feature; enabled: boolean; reason: string | null }[]) if ((FEATURES as readonly string[]).includes(r.feature)) m[r.feature] = { enabled: r.enabled !== false, reason: r.reason ?? null };
      return m;
    } catch { return {}; }
  })());
}
export const resetFeatures = () => { loaded = null; };

/** state of one feature; enabled until the list says otherwise */
export function useFeature(f: Feature): FeatureState {
  const [s, setS] = useState<FeatureState>({ enabled: true, reason: null });
  useEffect(() => { let on = true; void loadFeatures().then((m) => { if (on && m[f]) setS(m[f]!); }); return () => { on = false; }; }, [f]);
  return s;
}
