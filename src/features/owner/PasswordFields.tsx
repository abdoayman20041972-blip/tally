import { Field } from '../../ui/Field';
import { t } from '../../i18n/ar';
import type { PasswordDraft } from './password-draft';
import { MIN_PASSWORD_LENGTH } from '../../domain/password';

function chipClass(active: boolean): string {
  return active ? 'chip chip--active' : 'chip';
}

/**
 * اختيار الباسورد: «مولّد» (الافتراضي، زي الأول) أو «أكتبه بنفسي».
 * الاختيار زرارين ظاهرين مش سويتش مخفي، والقاعدة مكتوبة تحت الحقل.
 */
export function PasswordFields({ draft }: { draft: PasswordDraft }) {
  const inputType = draft.revealed ? 'text' : 'password';
  return (
    <div className="field">
      <span className="field__label">{t('passwordLabel')}</span>
      <div className="row">
        <button
          type="button"
          className={chipClass(draft.mode === 'generated')}
          aria-pressed={draft.mode === 'generated'}
          onClick={() => draft.setMode('generated')}
        >
          {t('passwordModeGenerated')}
        </button>
        <button
          type="button"
          className={chipClass(draft.mode === 'typed')}
          aria-pressed={draft.mode === 'typed'}
          onClick={() => draft.setMode('typed')}
        >
          {t('passwordModeTyped')}
        </button>
      </div>
      {draft.mode === 'typed' ? (
        <>
          <Field
            label={t('passwordTypedLabel')}
            type={inputType}
            autoComplete="new-password"
            dir="ltr"
            value={draft.password}
            onChange={draft.setPassword}
          />
          <Field
            label={t('passwordConfirmLabel')}
            type={inputType}
            autoComplete="new-password"
            dir="ltr"
            value={draft.confirmation}
            onChange={draft.setConfirmation}
          />
          <label className="field__check">
            <input
              type="checkbox"
              checked={draft.revealed}
              onChange={(event) => draft.setRevealed(event.target.checked)}
            />
            <span>{t('passwordReveal')}</span>
          </label>
        </>
      ) : null}
      <p className="muted">
        {draft.mode === 'typed'
          ? t('passwordRule', { count: MIN_PASSWORD_LENGTH })
          : t('passwordGeneratedHint')}
      </p>
    </div>
  );
}
