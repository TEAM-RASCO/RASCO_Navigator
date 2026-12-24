import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { usePrefs } from '../app/prefs';
import { Icon } from './Icons';

/** External link: new tab, no opener, visible icon and a spoken hint. */
export function ExtLink({ href, children, ...rest }: { href: string; children: ReactNode } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const { t } = usePrefs();
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" {...rest}>
      {children} <Icon name="external" size={14} /><span className="sr-only">（{t('link.external')}）</span>
    </a>
  );
}
