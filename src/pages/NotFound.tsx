import { usePrefs } from '../app/prefs';
import { Link } from '../app/router';
import { useTitle } from '../ui/common';

export function NotFoundPage({ message }: { message?: string }) {
  const { t } = usePrefs();
  useTitle(t('notFound.title'));
  return (
    <div className="page notfound">
      <div className="error-art" aria-hidden="true"><span>404</span></div>
      <h1>{t('notFound.title')}</h1>
      <p>{message ?? t('notFound.body')}</p>
      <p><Link to="/" className="btn btn-primary">{t('notFound.home')}</Link></p>
    </div>
  );
}
