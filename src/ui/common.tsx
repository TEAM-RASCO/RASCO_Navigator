import { GAME_STATUSES, STATUS_COLORS, STATUS_GROUP, STATUS_GROUPS, type GameStatus } from '../content/status';
import { useEffect, type ReactNode } from 'react';
import { usePrefs } from '../app/prefs';
import type { Game } from '../content/schema';
import { pickText } from '../i18n';
import type { MessageKey } from '../i18n';

/** Sets document.title as "<page> — RASCO Navigator". */
export function useTitle(page: string | null) {
  useEffect(() => { document.title = page ? `${page} — RASCO Navigator` : 'RASCO Navigator — TEAM RASCO'; }, [page]);
}

/** A panel in the Navigator style: title bar + body. */
export function Panel({ title, children, className = '', headingLevel = 2, id }: { title: ReactNode; children: ReactNode; className?: string; headingLevel?: 2 | 3; id?: string }) {
  const H = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <section className={`panel ${className}`} aria-labelledby={id}>
      <div className="panel-title"><H id={id}>{title}</H></div>
      <div className="panel-body">{children}</div>
    </section>
  );
}

export function PageHeader({ title, lead }: { title: string; lead?: ReactNode }) {
  useTitle(title);
  return (
    <header className="page-header">
      <h1>{title}</h1>
      {lead && <p className="lead">{lead}</p>}
    </header>
  );
}

/** Content text with its real language marked (content is ja master + en). */
export function LText({ value, as: As = 'span', className }: { value: { ja: string; en?: string | null }; as?: 'span' | 'p' | 'h1' | 'h2' | 'h3' | 'figcaption'; className?: string }) {
  const { prefs } = usePrefs();
  const { text, lang } = pickText(prefs.locale, value);
  return <As className={className} lang={lang} dir="auto">{text}</As>;
}

export function StatusBadge({ game }: { game: Pick<Game, 'status'> }) {
  const { t } = usePrefs();
  const c = STATUS_COLORS[game.status];
  return <span className={`badge badge-status badge-group-${STATUS_GROUP[game.status]}`} data-status={game.status} style={{ background: c.bg, color: c.fg, borderColor: c.border }} title={t(`status.desc.${game.status}` as MessageKey)}>{t(`status.${game.status}` as MessageKey)}</span>;
}

export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'empty' | 'warn' }) {
  return <div className={`notice notice-${tone}`} role="note">{children}</div>;
}

/** Legend of every development status, grouped by phase (Games page). */
export function StatusLegend({ highlight = [] }: { highlight?: GameStatus[] }) {
  const { t } = usePrefs();
  return (
    <details className="status-legend">
      <summary>{t('status.legend')}</summary>
      <div className="status-legend-groups">
        {STATUS_GROUPS.map((grp) => (
          <section key={grp} className={`status-legend-group sg-${grp}`}>
            <h3>{t(`status.group.${grp}` as MessageKey)}</h3>
            <dl>
              {GAME_STATUSES.filter((s) => STATUS_GROUP[s] === grp).map((s) => (
                <div key={s} className={highlight.includes(s) ? 'on' : undefined}>
                  <dt><StatusBadge game={{ status: s }} /></dt>
                  <dd>{t(`status.desc.${s}` as MessageKey)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </details>
  );
}
