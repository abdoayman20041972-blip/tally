/** مسار /sale — الحارس (صلاحية sale_open)، بوابة الجهاز، والشاشة (بند 6). */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { isPlaceholderCode, readDeviceCode } from '../../data/repos/device';
import { Button } from '../../ui/Button';
import { t } from '../../i18n/ar';
import { useDeviceSetup } from '../device/useDeviceSetup';
import { ScreenGate } from '../permissions/ScreenGate';
import { SaleScreen } from './SaleScreen';
import { saleSource } from './sale-source';

/**
 * بوابة الجهاز قبل البيع (المرحلة 3، بند 1).
 *
 * `readDeviceCode` بتولّد كود مؤقت `POC-XXXX` لو مفيش كود محفوظ على الجهاز،
 * وده حال أي جهاز ما كمّلش «إعداد الجهاز». شاشة البيع والسيرفر بيرفضوا الكود
 * المؤقت (`device_not_sale`)، فقبل كده الجهاز اللي ما اتسجّلش كان بياخد رفض من
 * غير مخرج — مع إن الخطة بتقول إن إعداد الجهاز بيظهر «مرة واحدة قبل أول
 * فاتورة»، والشاشة دي مكانتش متوصّلة بمسار البيع.
 *
 * البوابة بتقف بدل شاشة البيع طول ما الكود مؤقت، وبتسجّل الجهاز من نفس مسار
 * `useDeviceSetup` (نوع العملية `register_device`، والسيرفر هو الحكم). بعد
 * التسجيل الشاشة بتفتح على طول. الكاشير: التسجيل بيروح لمراجعة المالك زي ما
 * هو (`devicePending`)، والملكية ما بتتغيّرش.
 */
export function SalePage() {
  const [code, setCode] = useState(() => readDeviceCode());
  const refresh = useCallback(() => setCode(readDeviceCode()), []);
  return (
    <ScreenGate permission="sale_open">
      {isPlaceholderCode(code) ? (
        <DeviceSetupCard onRegistered={refresh} />
      ) : (
        <SaleScreen source={saleSource} />
      )}
    </ScreenGate>
  );
}

interface DeviceSetupCardProps {
  onRegistered: () => void;
}

/** كارت التسجيل: كود مقترح وزر واحد — و«إعداد الجهاز» لو عايز يختار بنفسه. */
function DeviceSetupCard({ onRegistered }: DeviceSetupCardProps) {
  const setup = useDeviceSetup();
  // `saved` بيبقى فيه الكود بعد ما السيرفر يرد `done` بس (نفس عقد الإعداد).
  useEffect(() => {
    if (setup.saved) onRegistered();
  }, [setup.saved, onRegistered]);
  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('deviceGateTitle')}</h1>
        <p className="muted">{t('deviceGateHint')}</p>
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
        <p className="muted">
          <Link to="/device">{t('deviceTitle')}</Link>
        </p>
      </section>
    </div>
  );
}
