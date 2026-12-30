import type * as React from 'react';
import { SupportUs } from '../ui/SupportUs';
import { usePrefs } from '../app/prefs';
import { SITE } from '../config/site';
import { gamesSorted } from '../content';
import type { MessageKey } from '../i18n';
import { communityLink, useCommunityData, type CommunityLink } from '../services/community';
import { useSiteLinks } from '../services/entries';
import { supabaseConfigured } from '../services/supabase';
import { PageHeader, Panel } from '../ui/common';
import { Icon } from '../ui/Icons';
import { SupportForm } from '../ui/SupportForm';

function OpenLink({ href }: { href: string | null }) {
  const { t } = usePrefs();
  return href
    ? <a className="btn" href={href} rel="noopener noreferrer" target={href.startsWith('https:') ? '_blank' : undefined}>{t('community.open')} <Icon name="external" size={14} /></a>
    : <span className="muted" data-unset="true">{t('community.unset')}</span>;
}
function DiscordLink({ link }: { link: CommunityLink }) {
  const { t } = usePrefs();
  if (link.state === 'closed') return <span className="badge badge-closed" data-closed="true">{t('community.closed')}</span>;
  return <OpenLink href={link.state === 'open' ? link.url : null} />;
}
/** the form further down on this page */
function FormBelow({ id }: { id: string }) {
  const { t } = usePrefs();
  return <button type="button" className="btn" onClick={() => { const el = document.getElementById(id); el?.scrollIntoView({ block: 'start' }); (document.getElementById(id.replace('-panel', '-cat')) as HTMLElement | null)?.focus({ preventScroll: true }); }}>{t('community.formBelow')} ↓</button>;
}

export function CommunityPage() {
  const { t } = usePrefs();
  const links = useSiteLinks();
  const data = useCommunityData();
  const team = communityLink('team', data);
  const rows: Array<{ key: MessageKey; el: React.ReactNode }> = [
    { key: 'community.discord', el: <DiscordLink link={team.state === 'unset' && SITE.contact.discord ? { state: 'open', url: SITE.contact.discord } : team} /> },
    { key: 'community.email', el: <OpenLink href={links.email ? `mailto:${links.email}` : null} /> },
    { key: 'community.form', el: links.contactForm || !supabaseConfigured ? <OpenLink href={links.contactForm} /> : <FormBelow id="inquiry-panel" /> },
    { key: 'community.feedback', el: links.feedbackForm || !supabaseConfigured ? <OpenLink href={links.feedbackForm} /> : <FormBelow id="feedback-panel" /> },
  ];
  return (
    <div className="page">
      <PageHeader title={t('community.title')} lead={t('community.intro')} />
      <Panel title={t('community.title')} id="c-list">
        <dl className="contact-list">
          {rows.map((r) => (
            <div key={r.key} className="contact-row">
              <dt>{t(r.key)}</dt>
              <dd>{r.el}</dd>
            </div>
          ))}
        </dl>
      </Panel>
      <Panel title={t('community.gameDiscord')} id="c-discord">
        <dl className="contact-list">
          {gamesSorted().filter((g) => g.status !== 'halted').map((g) => (
            <div key={g.id} className="contact-row" data-game={g.id}>
              <dt>{g.name} — Discord</dt>
              <dd><DiscordLink link={communityLink(g.id, data)} /></dd>
            </div>
          ))}
        </dl>
      </Panel>
      <SupportUs />
      <SupportForm kind="inquiry" />
      <SupportForm kind="feedback" />
      <Panel title={t('security.title')} id="c-security">
        <p>{t('security.text')}</p>
        {links.securityForm
          ? <a className="btn" href={links.securityForm} target="_blank" rel="noopener noreferrer">{t('security.open')} <Icon name="external" size={16} /></a>
          : <p className="muted">{t('security.unset')}</p>}
      </Panel>
    </div>
  );
}
