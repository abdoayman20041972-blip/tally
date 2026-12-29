/**
 * كارت «بيانات الجهاز» في الإعدادات (29 ديسمبر).
 *
 * بعد ما شاشة «تجربة المزامنة» اتشالت من التنقل ومن الإعدادات، المسح القسري
 * وإعادة تحميل البيانات بقوا كارت عادي للمالك هنا — نفس الكارت المحروس اللي
 * كان جوه تفاصيل المزامنة، من غير سطح الاختبار حواليه.
 */
import { t } from '../../i18n/ar';
import { LocalResetCard } from '../sync-status/LocalResetCard';

export function DeviceDataCard() {
  return (
    <section className="card">
      <h2 className="card__title">{t('settingsDeviceData')}</h2>
      <p className="muted">{t('settingsDeviceDataHint')}</p>
      <LocalResetCard />
    </section>
  );
}
