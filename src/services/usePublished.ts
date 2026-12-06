import { useEffect, useState } from 'react';
import { fetchPublished, type Kind, type PublishedSet } from './published';
import { supabaseConfigured } from './supabase';

/** null while loading (or when no backend is configured: then `configured` is false) */
export function usePublished(kind: Kind): { set: PublishedSet | null; loading: boolean; configured: boolean } {
  const [set, setSet] = useState<PublishedSet | null>(null);
  const [loading, setLoading] = useState(supabaseConfigured);
  useEffect(() => {
    if (!supabaseConfigured) return;
    let alive = true;
    void fetchPublished(kind).then((s) => { if (alive) { setSet(s); setLoading(false); } });
    return () => { alive = false; };
  }, [kind]);
  return { set, loading, configured: supabaseConfigured };
}
