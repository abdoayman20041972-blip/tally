/**
 * شاشة إعداد الجهاز (المرحلة 3، بند 1): بتظهر مرة واحدة قبل أول فاتورة.
 *
 * الكود هو اللي بيدخل رقم الفاتورة، والتسجيل لازم يوصل السيرفر `applied` قبل
 * أي بيع (رقم الفاتورة محجوز على السيرفر). الشاشة بتقترح أول كود فاضي وبتقول
 * «مستني موافقة» لو رجع review. الرسم في `DeviceSetupView`.
 */
import { useState } from 'react';
import { useDeviceSetup } from './useDeviceSetup';
import { DeviceSetupView } from './DeviceSetupView';

export function DeviceSetupPage() {
  const setup = useDeviceSetup();
  // تغيير كود مسجّل بيغيّر الجهاز اللي بياخد أرقام الفواتير: تأكيد بخطوتين،
  // من غير نوافذ المتصفح الأصلية (ممنوعة في المشروع).
  const [askChange, setAskChange] = useState(false);
  const needsConfirm = setup.saved !== null && setup.code !== setup.saved;
  return (
    <DeviceSetupView
      code={setup.code}
      name={setup.name}
      saved={setup.saved}
      suggested={setup.suggested}
      busy={setup.busy}
      message={setup.message}
      needsConfirm={needsConfirm}
      askChange={askChange}
      onCode={setup.setCode}
      onName={setup.setName}
      onSave={() => {
        if (needsConfirm && !askChange) {
          setAskChange(true);
          return;
        }
        void setup.save();
      }}
    />
  );
}
