/**
 * حالة قفل الجهاز بالـPIN (خطة 8.4): بتتطلب عند الفتح، وبعد الخمول
 * (5/15/30 دقيقة)، وبعد القفل اليدوي. المحاولات الغلط بتتقفل تصاعديًا.
 *
 * الحالة المشتركة في مستوى الموديول مش في الـhook: كل مسار بيعمل mount
 * لحارس جديد، ولو الحالة كانت جوه الـhook الجهاز كان هيتقفل مع كل تنقّل.
 */
import { useCallback, useEffect, useState } from 'react';
import { readAttempts, readPin, verifyPin, writeAttempts } from '../../data/repos/pin';
import {
  isLocked,
  normalizePin,
  registerFailure,
  registerSuccess,
  shouldAskForPin,
  type AttemptState,
} from '../../domain/pin';

export type GateState = 'open' | 'locked';
export type SubmitOutcome = 'ok' | 'wrong' | 'locked';

const TICK_MS = 30_000;

/** آخر لحظة كان الجهاز مفتوح فيها. null = مقفول (يدوي أو لسه ما اتفتحش). */
let unlockedAt: number | null = null;
let manualLock = false;

export interface PinGate {
  state: GateState;
  hasPin: boolean;
  attempts: AttemptState;
  submit(pin: string): Promise<SubmitOutcome>;
  lock(): void;
  refresh(): void;
  /** بعد ما المستخدم يعمل PIN بنفسه — مش منطقي نطلبها منه على طول. */
  markUnlocked(): void;
}

export function usePinGate(): PinGate {
  const [record, setRecord] = useState(() => readPin());
  const [attempts, setAttempts] = useState<AttemptState>(() => readAttempts());
  const [, setTick] = useState(0);

  const bump = useCallback(() => setTick((value) => value + 1), []);

  const refresh = useCallback(() => {
    setRecord(readPin());
    setAttempts(readAttempts());
    bump();
  }, [bump]);

  const open = record !== null && !manualLock;

  useEffect(() => {
    if (!open) return;
    if (unlockedAt === null) unlockedAt = Date.now();
    const touch = () => {
      unlockedAt = Date.now();
    };
    window.addEventListener('pointerdown', touch);
    window.addEventListener('keydown', touch);
    window.addEventListener('touchstart', touch);
    return () => {
      window.removeEventListener('pointerdown', touch);
      window.removeEventListener('keydown', touch);
      window.removeEventListener('touchstart', touch);
    };
  }, [open]);

  useEffect(() => {
    const id = window.setInterval(bump, TICK_MS);
    document.addEventListener('visibilitychange', bump);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', bump);
    };
  }, [bump]);

  const state: GateState = shouldAskForPin({
    hasPin: record !== null,
    unlockedAt,
    idleMinutes: record?.idleMinutes ?? 15,
    now: Date.now(),
    locked: manualLock,
  })
    ? 'locked'
    : 'open';

  const submit = useCallback(
    async (pin: string): Promise<SubmitOutcome> => {
      const current = readAttempts();
      const now = Date.now();
      if (isLocked(current, now)) return 'locked';

      const ok = await verifyPin(normalizePin(pin));
      if (ok) {
        writeAttempts(registerSuccess());
        setAttempts({ wrong: 0, lockedUntil: 0 });
        manualLock = false;
        unlockedAt = Date.now();
        bump();
        return 'ok';
      }

      const next = registerFailure(current, now);
      writeAttempts(next);
      setAttempts(next);
      return isLocked(next, now) ? 'locked' : 'wrong';
    },
    [bump],
  );

  const lock = useCallback(() => {
    manualLock = true;
    unlockedAt = null;
    bump();
  }, [bump]);

  const markUnlocked = useCallback(() => {
    manualLock = false;
    unlockedAt = Date.now();
    bump();
  }, [bump]);

  return { state, hasPin: record !== null, attempts, submit, lock, refresh, markUnlocked };
}

/** للاختبارات: تصفير الحالة المشتركة. */
export function resetPinGateForTests(): void {
  unlockedAt = null;
  manualLock = false;
}
