// Shown in place of a page that failed to draw (Q317): follows the theme, offers a way on, and lists diagnostic details that
// contain no personal data and no internals beyond the error text itself.
import { Component, type ReactNode } from 'react';
import { usePrefs } from '../app/prefs';
import { Link } from '../app/router';
import { BUILD_VERSION } from '../config/version';

/** error text for display: no addresses with query, no tokens, short */
export const safeError = (e: unknown) => String((e as Error)?.message ?? e).replace(/https?:\/\/\S+/g, '[url]').replace(/[A-Za-z0-9_-]{32,}/g, '[…]').slice(0, 200);

function Screen({ error, path, retry }: { error: unknown; path: string; retry: () => void }) {
  const { t, prefs } = usePrefs();
  const info = [`RASCO Navigator ${BUILD_VERSION}`, `path: ${path.split('?')[0]}`, `theme: ${prefs.theme} / ${prefs.locale} / ${prefs.perf ?? 'standard'}`, `online: ${navigator.onLine}`, `time: ${new Date().toISOString().slice(0, 16)}Z`, `error: ${safeError(error)}`].join('\n');
  // a page part that could not be loaded is usually an update of the site: reloading fetches the new parts
  const stale = /dynamically imported module|Importing a module script failed|Failed to fetch/i.test(String((error as Error)?.message ?? ''));
  return (
    <div className="page notfound error-screen" role="alert">
      <div className="error-art" aria-hidden="true"><span>!</span></div>
      <h1>{t('error.title')}</h1>
      <p>{t(stale ? 'error.stale' : 'error.body')}</p>
      <p className="row">
        <button type="button" className="btn btn-primary" onClick={() => (stale ? window.location.reload() : retry())}>{t(stale ? 'toolbar.reload' : 'error.retry')}</button>
        <Link to="/" className="btn">{t('notFound.home')}</Link>
      </p>
      <details><summary>{t('error.details')}</summary><pre dir="ltr">{info}</pre>
        <button type="button" className="btn-mini" onClick={() => void navigator.clipboard?.writeText(info)}>{t('error.copy')}</button> <span className="muted small">{t('error.detailsNote')}</span></details>
    </div>
  );
}

export class ErrorScreen extends Component<{ children: ReactNode; path: string }, { error: unknown }> {
  state = { error: null as unknown };
  static getDerivedStateFromError(error: unknown) { return { error: error ?? new Error('unknown') }; }
  render() { return this.state.error ? <Screen error={this.state.error} path={this.props.path} retry={() => this.setState({ error: null })} /> : this.props.children; }
}
