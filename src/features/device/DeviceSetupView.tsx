/**
 * شاشة إعداد الجهاز كمكوّن عرض (خطة 7.4، بند القبول د).
 *
 * الشاشة (`DeviceSetupPage`) بتمسك الحالة والحفظ (`useDeviceSetup`)؛ المكوّن ده
 * بيرسم بس، فالمعرض البصري بيرسمه ببيانات ثابتة.
 */
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { t } from '../../i18n/ar';

export interface DeviceSetupViewProps {
  code: string;
  name: string;
  saved: string | null;
  suggested: string;
  busy: boolean;
  message: string | null;
  needsConfirm: boolean;
  askChange: boolean;
  onCode: (code: string) => void;
  onName: (name: string) => void;
  onSave: () => void;
}

export function DeviceSetupView({
  code,
  name,
  saved,
  suggested,
  busy,
  message,
  needsConfirm,
  askChange,
  onCode,
  onName,
  onSave,
}: DeviceSetupViewProps) {
  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('deviceTitle')}</h1>
        <p className="muted">{t('deviceIntro')}</p>
        {saved ? (
          <p className="muted">
            {t('deviceSaved')}: <bdi dir="ltr">{saved}</bdi>
          </p>
        ) : null}
        <Field label={t('deviceCode')} value={code} onChange={onCode} />
        <p className="muted">{t('deviceCodeHint')}</p>
        <Field label={t('deviceName')} value={name} onChange={onName} />
        <p className="muted">
          {t('deviceSuggested')}: <bdi dir="ltr">{suggested}</bdi>
        </p>
        {message ? (
          <p className="muted" role="status">
            {message}
          </p>
        ) : null}
        <Button onClick={onSave} loading={busy}>
          {needsConfirm && askChange ? t('deviceChangeConfirm') : t('deviceSave')}
        </Button>
      </section>
    </div>
  );
}
