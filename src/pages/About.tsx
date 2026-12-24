import { SupportUs } from '../ui/SupportUs';
import { asset } from '../config/build';
import { usePrefs } from '../app/prefs';
import { PageHeader, Panel } from '../ui/common';

// Concise team introduction. No founder / member identities are published by default.
export function AboutPage() {
  const { t } = usePrefs();
  return (
    <div className="page about">
      <PageHeader title={t('about.title')} />
      <div className="about-art">
        <img src={asset("/brand/rasco-slogan.jpg")} alt="TEAM RASCO — MAKE WORLDS. MOVE PEOPLE." width={1536} height={1086} loading="lazy" decoding="async" />
      </div>
      <Panel title="TEAM RASCO" id="a-team">
        <p>{t('about.body')}</p>
        <p><strong>{t('about.slogan')}:</strong> <span lang="en">MAKE WORLDS. MOVE PEOPLE.</span></p>
      </Panel>
      <Panel title={t('about.site')} id="a-site">
        <p>{t('about.siteBody')}</p>
      </Panel>
      <SupportUs />
    </div>
  );
}
