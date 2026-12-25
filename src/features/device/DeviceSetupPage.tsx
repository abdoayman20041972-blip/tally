/**
 * شاشة إعداد الجهاز (المرحلة 3، بند 1): بتظهر مرة واحدة قبل أول فاتورة.
 *
 * الكود هو اللي بيدخل رقم الفاتورة، والتسجيل لازم يوصل السيرفر `applied` قبل
 * أي بيع (رقم الفاتورة محجوز على السيرفر). الشاشة بتقترح أول كود فاضي وبتقول
 * «مستني موافقة» لو رجع review.
 */
import { useState } from 'react';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { t } from '../../i18n/ar';
import { useDeviceSetup } from './useDeviceSetup';

export function DeviceSetupPage() {
  const setup = useDeviceSetup();
  // تغيير كود مسجّل بيغيّر الجهاز اللي بياخد أرقام الفواتير: تأكيد بخطوتين،
  // من غير نوافذ المتصفح الأصلية (ممنوعة في المشروع).
  const [askChange, setAskChange] = useState(false);
  const needsConfirm = setup.saved !== null && setup.code !== setup.saved;
  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('deviceTitle')}</h1>
        <p className="muted">{t('deviceIntro')}</p>
        {setup.saved ? (
          <p className="muted">
            {t('deviceSaved')}: <bdi dir="ltr">{setup.saved}</bdi>
          </p>
        ) : null}
        <Field label={t('deviceCode')} value={setup.code} onChange={setup.setCode} />
        <p className="muted">{t('deviceCodeHint')}</p>
        <Field label={t('deviceName')} value={setup.name} onChange={setup.setName} />
        <p className="muted">
          {t('deviceSuggested')}: <bdi dir="ltr">{setup.suggested}</bdi>
        </p>
        {setup.message ? (
          <p className="muted" role="status">
            {setup.message}
          </p>
        ) : null}
        <Button
          onClick={() => {
            if (needsConfirm && !askChange) {
              setAskChange(true);
              return;
            }
            void setup.save();
          }}
          loading={setup.busy}
        >
          {needsConfirm && askChange ? t('deviceChangeConfirm') : t('deviceSave')}
        </Button>
      </section>
    </div>
  );
}
