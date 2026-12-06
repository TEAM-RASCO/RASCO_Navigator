import { useMemo, useState, type FormEvent } from 'react';
import { usePrefs } from '../app/prefs';
import { useRouter } from '../app/router';
import { gameById } from '../content';
import type { MessageKey } from '../i18n';
import { collectDiagnostics } from '../services/diagnostics';
import { FEEDBACK_CATEGORIES, INQUIRY_CATEGORIES, LIMITS, newIdempotencyKey, SERVICES, submitSupport, type SupportOutcome } from '../services/support';
import { supabaseConfigured } from '../services/supabase';
import { Notice, Panel } from './common';

type Kind = 'inquiry' | 'feedback';

export function SupportForm({ kind }: { kind: Kind }) {
  const { t } = usePrefs();
  const { path } = useRouter();
  const p = `support.${kind}`;
  const cats = kind === 'inquiry' ? INQUIRY_CATEGORIES : FEEDBACK_CATEGORIES;
  const [f, setF] = useState({ category: '', game: '', subject: '', body: '', contact_name: '', reply_email: '', want_reply: kind === 'inquiry', website: '' });
  const [withDiag, setWithDiag] = useState(true);
  const diagnostics = useMemo(() => collectDiagnostics(path), [path]);
  const [key, setKey] = useState(newIdempotencyKey);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<SupportOutcome | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((o) => ({ ...o, [k]: e.target.value }));
  const id = (x: string) => `${kind}-${x}`;

  if (!supabaseConfigured) {
    return <Panel title={t(`${p}.title` as MessageKey)} id={id('panel')}><Notice tone="warn">{t('support.unconfigured')}</Notice></Panel>;
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setRes(null);
    const r = await submitSupport({ kind, ...f, game: f.game || null, diagnostics: withDiag ? diagnostics : null }, key);
    setRes(r); setBusy(false);
    if (r.ok) { setF((o) => ({ ...o, subject: '', body: '' })); setKey(newIdempotencyKey()); } // same key on retry = no duplicate ticket
  };
  const needEmail = kind === 'inquiry' && f.want_reply;
  const fieldErr = (name: string) => !res?.ok && res?.reason === 'invalid' && res.fields?.some((x) => x === name || x.startsWith(name));

  return (
    <Panel title={t(`${p}.title` as MessageKey)} id={id('panel')}>
      <p className="muted">{t(`${p}.lead` as MessageKey)}</p>
      <form className="support-form" onSubmit={(e) => void submit(e)} noValidate={false}>
        <label htmlFor={id('cat')}>{t('support.category')}</label>
        <select id={id('cat')} required value={f.category} onChange={set('category')} aria-invalid={fieldErr('category') || undefined}>
          <option value="">{t('support.choose')}</option>
          {cats.map((c) => <option key={c} value={c}>{t(`support.cat.${c}` as MessageKey)}</option>)}
        </select>
        <label htmlFor={id('game')}>{t('support.game')}</label>
        <select id={id('game')} value={f.game} onChange={set('game')}>
          <option value="">{t('support.notSpecified')}</option>
          {SERVICES.map((s) => <option key={s} value={s}>{gameById(s)?.name ?? t(`support.service.${s}` as MessageKey)}</option>)}
        </select>
        <label htmlFor={id('subject')}>{t('support.subject')}</label>
        <input id={id('subject')} required maxLength={LIMITS.subject} value={f.subject} onChange={set('subject')} aria-invalid={fieldErr('subject') || undefined} />
        <label htmlFor={id('body')}>{t('support.body')}</label>
        <textarea id={id('body')} required rows={6} maxLength={LIMITS.body} value={f.body} onChange={set('body')} aria-invalid={fieldErr('body') || undefined} />
        <label htmlFor={id('name')}>{t('support.name')}</label>
        <input id={id('name')} maxLength={LIMITS.name} autoComplete="nickname" value={f.contact_name} onChange={set('contact_name')} />
        {kind === 'inquiry' && (
          <label className="check"><input type="checkbox" checked={f.want_reply} onChange={(e) => setF((o) => ({ ...o, want_reply: e.target.checked }))} /> {t('support.wantReply')}</label>
        )}
        <label htmlFor={id('email')}>{t('support.email')}{needEmail ? '' : ` ${t('support.optional')}`}</label>
        <input id={id('email')} type="email" required={needEmail} maxLength={LIMITS.email} autoComplete="email" value={f.reply_email} onChange={set('reply_email')} aria-invalid={fieldErr('reply_email') || undefined} />
        {kind === 'feedback' && !f.reply_email && <p className="muted small">{t('support.noReplyNote')}</p>}
        {/* honeypot: hidden from people and assistive tech; bots that fill it are rejected */}
        <div className="hp" aria-hidden="true"><label>Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')} /></label></div>

        <fieldset className="diag">
          <legend>{t('support.diagTitle')}</legend>
          <label className="check"><input type="checkbox" checked={withDiag} onChange={(e) => setWithDiag(e.target.checked)} /> {t('support.diagInclude')}</label>
          {withDiag && (
            <dl className="diag-list">
              {Object.entries(diagnostics).map(([k, v]) => <div key={k}><dt>{t(`support.diag.${k}` as MessageKey)}</dt><dd><code>{v}</code></dd></div>)}
            </dl>
          )}
          <p className="muted small">{t('support.diagNever')}</p>
        </fieldset>
        <p className="muted small">{t('support.attachUnavailable')}</p>
        <p className="muted small">{t('support.privacy')}</p>
        <button className="btn" type="submit" disabled={busy}>{busy ? t('support.sending') : t('support.submit')}</button>
      </form>
      {res && <Outcome res={res} />}
    </Panel>
  );
}

function Outcome({ res }: { res: SupportOutcome }) {
  const { t } = usePrefs();
  if (res.ok) {
    return <div role="status" className={`notice notice-${res.outcome === 'sent' ? 'info' : 'warn'}`}><p><strong>{t('support.ticket')}: {res.ticket}</strong></p><p>{t(`support.outcome.${res.outcome}` as MessageKey)}</p></div>;
  }
  return <div role="alert" className="notice notice-warn"><p>{t(`support.error.${res.reason}` as MessageKey)}</p></div>;
}
