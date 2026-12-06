import { usePrefs } from '../../app/prefs';
import { LOCALES, LOCALE_FLAG, LOCALE_REVIEW, MESSAGES, translationStatus, type Locale, type MessageKey } from '../../i18n';

/** English name of a locale via Intl.DisplayNames (falls back to the code on old browsers) */
export function englishName(l: Locale): string {
  try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(l) ?? l; } catch { return l; }
}

/**
 * Language selector (Q228/Q232): flag + native name + English name + translation state. A flag is only a visual hint
 * for a language, not a country (explained below the list); the name is always shown.
 */
export function LanguagePicker({ compact = false }: { compact?: boolean }) {
  const { t, prefs, set } = usePrefs();
  return (
    <fieldset className={`lang-picker${compact ? ' compact' : ''}`}>
      <legend className="sr-only">{t('settings.language')}</legend>
      {LOCALES.map((l) => {
        const st = translationStatus(l); const pct = Math.round((st.translated / st.total) * 100);
        return (
          <label key={l} className={`lang-choice${prefs.locale === l ? ' selected' : ''}`}>
            <input type="radio" name={compact ? 'lang-first' : 'lang'} value={l} checked={prefs.locale === l} onChange={() => set({ locale: l })} />
            <span className="lang-flag" aria-hidden="true">{LOCALE_FLAG[l]}</span>
            <span className="lang-names"><span lang={l} dir="auto">{MESSAGES[l]['meta.langName']}</span>{!compact && <span className="muted small"> {englishName(l)}</span>}</span>
            {!compact && <span className={`badge lang-state lang-${LOCALE_REVIEW[l]}`}>{t(`lang.state.${LOCALE_REVIEW[l]}` as MessageKey)}{LOCALE_REVIEW[l].startsWith('partial') ? ` ${pct}%` : ''}</span>}
          </label>
        );
      })}
      {!compact && <p className="muted small">{t('settings.languageNote')} {t('settings.flagNote')}</p>}
    </fieldset>
  );
}
