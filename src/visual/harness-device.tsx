/**
 * شاشة إعداد الجهاز في المعرض البصري: نفس `DeviceSetupView` ببيانات ثابتة.
 *
 * `mode=confirm` بيفتح حالة تغيير كود مسجّل (زر التأكيد بخطوتين).
 */
import { useState } from 'react';
import { DeviceSetupView } from '../features/device/DeviceSetupView';

export function DeviceSetupDemo({ mode }: { mode: string }) {
  const [code, setCode] = useState(mode === 'confirm' ? 'B3' : 'A1');
  const [name, setName] = useState('جهاز الكاشير');
  const [askChange, setAskChange] = useState(false);
  const saved = 'A1';
  const needsConfirm = code !== saved;
  return (
    <DeviceSetupView
      code={code}
      name={name}
      saved={saved}
      suggested="A2"
      busy={false}
      message={null}
      needsConfirm={needsConfirm}
      askChange={askChange}
      onCode={(next) => setCode(next.toUpperCase())}
      onName={setName}
      onSave={() => setAskChange(needsConfirm ? true : false)}
    />
  );
}
