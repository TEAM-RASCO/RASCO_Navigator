import { SupportUs } from '../ui/SupportUs';
import { useEffect, useState } from 'react';
import { usePrefs } from '../app/prefs';
import { DISCORD_INVITE_RE, SITE } from '../config/site';
import { gamesSorted } from '../content';
import type { MessageKey } from '../i18n';
import { publicClient } from '../services/supabase';
import { PageHeader, Panel } from '../ui/common';
import { Icon } from '../ui/Icons';
import { SupportForm } from '../ui/SupportForm';

/** Published Discord links from the staff console (only genuine invite URLs); environment values are the fallback. */
function useDiscordLinks(): Record<string, string | null> {
  const [links, setLinks] = useState<Record<string, string | null>>(SITE.discord);
  useEffect(() => {
    const c = publicClient();
    if (!c) return;
    let alive = true;
    void c.then((cl) => cl.from('public_community_links').select('key, url')).then(({ data }) => {
      if (!alive || !Array.isArray(data)) return;
      const next = { ...SITE.discord };
      for (const r of data as { key: string; url: string }[]) {
        const k = r.key === 'team' ? 'team' : r.key.replace(/^game:/, '');
        if (DISCORD_INVITE_RE.test(r.url)) next[k] = r.url;
      }
      setLinks(next);
    }, () => undefined);
    return () => { alive = false; };
  }, []);
  return links;
}

function OpenLink({ href }: { href: string | null }) {
  const { t } = usePrefs();
  return href
    ? <a className="btn" href={href} rel="noopener noreferrer" target={href.startsWith('https:') ? '_blank' : undefined}>{t('community.open')} <Icon name="external" size={14} /></a>
    : <span className="muted" data-unset="true">{t('community.unset')}</span>;
}

export function CommunityPage() {
  const { t } = usePrefs();
  const c = SITE.contact;
  const discord = useDiscordLinks();
  const rows: Array<{ key: MessageKey; href: string | null }> = [
    { key: 'community.discord', href: discord.team ?? c.discord },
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
              <dd><OpenLink href={r.href} /></dd>
            </div>
          ))}
        </dl>
      </Panel>
      <Panel title={t('community.gameDiscord')} id="c-discord">
        <dl className="contact-list">
          {gamesSorted().filter((g) => g.status !== 'halted').map((g) => (
            <div key={g.id} className="contact-row" data-game={g.id}>
              <dt>{g.name} — Discord</dt>
              <dd><OpenLink href={discord[g.id] ?? null} /></dd>
            </div>
          ))}
        </dl>
      </Panel>
      <SupportUs />
      <SupportForm kind="inquiry" />
      <SupportForm kind="feedback" />
      <Panel title={t('security.title')} id="c-security">
        <p>{t('security.text')}</p>
        {SITE.securityForm
          ? <a className="btn" href={SITE.securityForm} target="_blank" rel="noopener noreferrer">{t('security.open')} <Icon name="external" size={16} /></a>
          : <p className="muted">{t('security.unset')}</p>}
      </Panel>
    </div>
  );
}
