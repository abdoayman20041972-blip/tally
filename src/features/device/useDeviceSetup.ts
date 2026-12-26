/**
 * حالة إعداد الجهاز (المرحلة 3، بند 1).
 *
 * الكود المقترح = أول كود فاضي (A1, A2…)، والاسم الافتراضي «جهاز المحل».
 * الكود المحفوظ في `devices` هو اللي بيدخل رقم الفاتورة، والحفظ بيمر من نوع
 * `register_device` الموجود (المرحلة 1) — مفيش نوع جديد.
 */
import { useCallback, useEffect, useState } from 'react';
import { getDb } from '../../data/db';
import { currentShopId } from '../../data/repos/op-log';
import { readDeviceCode, saveDeviceCode } from '../../data/repos/device';
import { listDevices, registerDevice } from '../../data/repos/devices';
import { opStatusForTarget } from '../../data/repos/pending-ops';
import { nudgeUpload } from '../../data/ops-nudge';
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
 * أول 10 أكواد فاضية: احتمالية التصادم بتقل، والسيرفر لسه هو الحكم النهائي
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

/**
 * استنى رد السيرفر على عملية الجهاز (١٠ ثواني كحد أقصى، كل نص ثانية).
 *
 * أوفلاين بيرجع null بعد المهلة، والشاشة بتقول «مستني رد السيرفر» بدل ما تدّعي
 * إن الجهاز اتسجل — والكود مش بيتحفظ، فالشاشة بتفضل تعرض إن التسجيل لسه ما تمّ.
 */
const OP_WAIT_MS = 10000;
const OP_POLL_MS = 500;

async function waitForOp(deviceId: string): Promise<string | null> {
  const deadline = Date.now() + OP_WAIT_MS;
  for (;;) {
    const status = await opStatusForTarget(getDb(), 'devices', deviceId);
    if (status === 'done' || status === 'review' || status === 'rejected') return status;
    if (Date.now() >= deadline) return status;
    await new Promise((resolve) => setTimeout(resolve, OP_POLL_MS));
  }
}

/** صف جهاز اترفض على السيرفر: يتشال محليًا بدل ما يفضل جهاز وهمي في القايمة. */
async function dropLocalDevice(deviceId: string): Promise<void> {
  await getDb().execute('DELETE FROM devices WHERE id = ?', [deviceId]);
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
      // الصف بيتكتب محليًا الأول (الكتابة المتفائلة)، لكن «اتسجل» ما بتتقالش
      // غير لما السيرفر يرد: `done` بس هو التسجيل، و`review` مستني المالك،
      // و`rejected` معناه الكود محجوز — والكود ما بيتحفظش في الحالتين
      // (مراجعة جيمناي هليوم، عالي-8).
      const deviceId = await registerDevice(
        state.code,
        state.name.trim() || t('deviceDefaultName'),
      );
      nudgeUpload();
      const status = await waitForOp(deviceId);
      if (status === 'done') {
        saveDeviceCode(state.code);
        setState((prev) => ({ ...prev, busy: false, saved: state.code, message: t('deviceDone') }));
        await load();
        return;
      }
      setState((prev) => ({
        ...prev,
        busy: false,
        saved: null,
        message: status === 'rejected' ? t('deviceTaken') : t('devicePending'),
      }));
      if (status === 'rejected') await dropLocalDevice(deviceId);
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
