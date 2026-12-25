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

/**
 * كود مقترح من A1..A99 — نفس شكل الكود المسموح على السيرفر.
 *
 * «أول كود فاضي» كان بيخلي جهازين أوفلاين (مش شايفين أجهزة بعض) يقترحوا نفس
 * الكود، والثاني بيتصادم عند التسجيل (مراجعة ميوز، ع-14). بنختار عشوائيًا من
 * أول ١٠ أكواد فاضية: احتمالية التصادم بتقل، والسيرفر لسه هو الحكم النهائي
 * (`device_code_taken`).
 */
export function suggestCode(taken: string[], pick: () => number = Math.random): string {
  const used = new Set(taken);
  const free: string[] = [];
  for (let letter = 65; letter <= 90; letter += 1) {
    for (let number = 1; number <= 99; number += 1) {
      const candidate = `${String.fromCharCode(letter)}${number}`;
      if (used.has(candidate)) continue;
      free.push(candidate);
      if (free.length === 10) {
        return free[Math.min(free.length - 1, Math.floor(pick() * free.length))] as string;
      }
    }
  }
  return free[0] ?? 'A1';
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
    // تغيير كود مسجّل بيغيّر الجهاز اللي بياخد أرقام الفواتير — يتأكد الأول.
    if (state.saved && state.code !== state.saved && !window.confirm(t('deviceChangeConfirm'))) {
      return;
    }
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
