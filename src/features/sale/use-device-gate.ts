/**
 * بوابة الجهاز قبل البيع (مراجعة GLM، عالي-2).
 *
 * الجهاز لازم يكون مسجّل والعملية `applied` (يعني صف `devices` نزل محليًا)
 * قبل أي بيع، لأن رقم الفاتورة مبني على كود الجهاز. الفحص هنا بيسبق الشاشة،
 * فالرسالة بتظهر بالعربي بدل ما العملية تفشل عند الإرسال.
 */
import { useEffect, useState } from 'react';
import { currentShopId } from '../../data/repos/op-log';
import { readDeviceCode } from '../../data/repos/device';
import { listDevices } from '../../data/repos/devices';

export type DeviceGate = 'loading' | 'ready' | 'missing' | 'pending';

/** `POC-` كود مؤقت من المرحلة 0، مش جهاز بيع مسجّل. */
function isSaleDevice(code: string | null): code is string {
  return Boolean(code) && !String(code).startsWith('POC-');
}

export function useDeviceGate(): { gate: DeviceGate; code: string } {
  const [state, setState] = useState<{ gate: DeviceGate; code: string }>({
    gate: 'loading',
    code: '',
  });

  useEffect(() => {
    let alive = true;
    void (async () => {
      const code = readDeviceCode();
      const shopId = await currentShopId();
      const devices = shopId ? await listDevices(shopId) : [];
      if (!alive) return;
      if (!isSaleDevice(code)) {
        setState({ gate: 'missing', code: '' });
        return;
      }
      const applied = devices.some((row) => row.code === code);
      setState({ gate: applied ? 'ready' : 'pending', code });
    })();
    return () => {
      alive = false;
    };
  }, []);

  return state;
}
