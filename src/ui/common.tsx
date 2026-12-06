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
export function LText({ value, as: As = 'span', className }: { value: { ja: string; en?: string | null }; as?: 'span' | 'p' | 'h2' | 'h3' | 'figcaption'; className?: string }) {
  const { prefs } = usePrefs();
  const { text, lang } = pickText(prefs.locale, value);
  return <As className={className} lang={lang} dir="auto">{text}</As>;
}

export function StatusBadge({ game }: { game: Game }) {
  const { t } = usePrefs();
  return <span className={`badge badge-${game.status}`}>{t(`status.${game.status}` as MessageKey)}</span>;
}

export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'empty' | 'warn' }) {
  return <div className={`notice notice-${tone}`} role="note">{children}</div>;
}
