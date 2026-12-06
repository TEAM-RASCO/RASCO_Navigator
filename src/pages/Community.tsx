import { usePrefs } from '../app/prefs';
import { SITE } from '../config/site';
import type { MessageKey } from '../i18n';
import { PageHeader, Panel } from '../ui/common';
import { Icon } from '../ui/Icons';

export function CommunityPage() {
  const { t } = usePrefs();
  const c = SITE.contact;
  const rows: Array<{ key: MessageKey; href: string | null }> = [
    { key: 'community.discord', href: c.discord },
    { key: 'community.email', href: c.email ? `mailto:${c.email}` : null },
    { key: 'community.form', href: c.contactForm },
    { key: 'community.feedback', href: c.feedbackForm },
  ];
  return (
    <div className="page">
      <PageHeader title={t('community.title')} lead={t('community.intro')} />
      <Panel title={t('community.title')} id="c-list">
        <dl className="contact-list">
          {rows.map((r) => (
            <div key={r.key} className="contact-row">
              <dt>{t(r.key)}</dt>
              <dd>
                {r.href
                  ? <a className="btn" href={r.href} rel="noopener noreferrer" target={r.href.startsWith('https:') ? '_blank' : undefined}>{t('community.open')} <Icon name="external" size={14} /></a>
                  : <span className="muted" data-unset="true">{t('community.unset')}</span>}
              </dd>
            </div>
          ))}
        </dl>
      </Panel>
    </div>
  );
}
