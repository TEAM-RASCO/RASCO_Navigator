import { usePrefs } from '../app/prefs';
import { SITE } from '../config/site';
import { Panel } from './common';
import { ExtLink } from './ExtLink';

/** Optional donations to TEAM RASCO. Separate from playing; no rewards are promised; no button until a page is set. */
export function SupportUs({ id = 'support-us' }: { id?: string }) {
  const { t } = usePrefs();
  return (
    <Panel title={t('donate.title')} id={id} className="support-us">
      <p><strong>{t('donate.lead')}</strong></p>
      <p>{t('donate.body')}</p>
      <p>{t('donate.optional')}</p>
      {SITE.donateUrl
        ? <p><ExtLink className="btn" href={SITE.donateUrl}>{t('donate.button')}</ExtLink></p>
        : <p className="muted small" data-donate="unset">{t('donate.unset')}</p>}
    </Panel>
  );
}
