/**
 * شاشة إعداد الجهاز (المرحلة 3، بند 1): بتظهر مرة واحدة قبل أول فاتورة.
 *
 * الكود هو اللي بيدخل رقم الفاتورة، والتسجيل لازم يوصل السيرفر `applied` قبل
 * أي بيع (رقم الفاتورة محجوز على السيرفر). الشاشة بتقترح أول كود فاضي وبتقول
 * «مستني موافقة» لو رجع review.
 */
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { t } from '../../i18n/ar';
import { useDeviceSetup } from './useDeviceSetup';

export function DeviceSetupPage() {
  const setup = useDeviceSetup();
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
        <Button onClick={() => void setup.save()} loading={setup.busy}>
          {t('deviceSave')}
        </Button>
      </section>
    </div>
  );
}
