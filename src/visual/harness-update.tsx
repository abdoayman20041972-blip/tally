/**
 * المعرض: بيحقن حالة التحديث في `update-store` عشان صف التحديث في الإعدادات
 * يتلقط في الحالتين. مفيش بانر — التطبيق نفسه مبقالوش بانر (1 يناير 2027).
 */
import { useEffect, useState } from 'react';
import { setUpdateState } from '../features/update/update-store';

export function HarnessUpdate({ available }: { available: boolean }) {
  const [applied, setApplied] = useState(false);

  useEffect(() => {
    setUpdateState({ available, apply: () => setApplied(true) });
  }, [available]);

  return applied ? <p data-testid="update-applied">Update action received</p> : null;
}
