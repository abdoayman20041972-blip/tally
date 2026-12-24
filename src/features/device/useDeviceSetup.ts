/**
 * حالة إعداد الجهاز (المرحلة 3، بند 1).
 *
 * الكود المقترح = أول كود فاضي (A1, A2…)، والاسم الافتراضي «جهاز المحل».
 * الكود المحفوظ في `devices` هو اللي بيدخل رقم الفاتورة، والحفظ بيمر من نوع
 * `register_device` الموجود (المرحلة 1) — مفيش نوع جديد.
 */
import { useCallback, useEffect, useState } from 'react';
import { currentShopId } from '../../data/repos/op-log';
import { readDeviceCode, saveDeviceCode } from '../../data/repos/device';
import { listDevices, registerDevice } from '../../data/repos/devices';
import { t } from '../../i18n/ar';

export interface DeviceSetupState {
  status: 'loading' | 'ready';
  code: string;
  name: string;
  taken: string[];
  saved: string | null;
  suggested: string;
  busy: boolean;
  message: string | null;
}

const CODE = /^[A-Z][1-9][0-9]{0,2}$/;

/** أول كود فاضي من A1..A99 — نفس شكل الكود المسموح على السيرفر. */
export function suggestCode(taken: string[]): string {
  const used = new Set(taken);
  for (let letter = 65; letter <= 90; letter += 1) {
    for (let number = 1; number <= 99; number += 1) {
      const candidate = `${String.fromCharCode(letter)}${number}`;
      if (!used.has(candidate)) return candidate;
    }
  }
  return 'A1';
}

export function useDeviceSetup() {
  const [state, setState] = useState<DeviceSetupState>({
    status: 'loading',
    code: '',
    name: t('deviceDefaultName'),
    taken: [],
    saved: null,
    suggested: 'A1',
    busy: false,
    message: null,
  });

  const load = useCallback(async () => {
    const shopId = await currentShopId();
    const devices = shopId ? await listDevices(shopId) : [];
    const taken = devices.map((row) => row.code);
    const saved = readDeviceCode();
    const suggested = suggestCode(taken);
    setState((prev) => ({
      ...prev,
      status: 'ready',
      taken,
      saved: taken.includes(saved) ? saved : null,
      suggested,
      code: prev.code || (taken.includes(saved) ? saved : suggested),
    }));
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = useCallback(async () => {
    if (!CODE.test(state.code)) {
      setState((prev) => ({ ...prev, message: t('deviceCodeHint') }));
      return;
    }
    setState((prev) => ({ ...prev, busy: true, message: null }));
    try {
      await registerDevice(state.code, state.name.trim() || t('deviceDefaultName'));
      saveDeviceCode(state.code);
      setState((prev) => ({ ...prev, busy: false, saved: state.code, message: t('deviceDone') }));
      await load();
    } catch (error) {
      const code = (error as { message?: string })?.message ?? '';
      setState((prev) => ({
        ...prev,
        busy: false,
        message: code.includes('device_code_taken') ? t('deviceTaken') : t('devicePending'),
      }));
    }
  }, [load, state.code, state.name]);

  return {
    ...state,
    setCode: (code: string) => setState((prev) => ({ ...prev, code: code.toUpperCase() })),
    setName: (name: string) => setState((prev) => ({ ...prev, name })),
    save,
  };
}
