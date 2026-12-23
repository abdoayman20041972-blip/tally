/** حالة بوابة المالك في الواجهة: النتيجة المخزّنة فورًا، والتحقق بعدها. */
import { useCallback, useEffect, useState } from 'react';
import {
  lookupMyMembership,
  peekMyMembership,
  recheckMyMembership,
} from '../../data/repos/membership';
import { currentUserId } from '../../app/auth-operations';
import { readOwnerMemory, writeOwnerMemory } from '../../infra/owner-memory';
import { useSession } from './useSession';
import { resolveOwnerGate, runOwnerGate, type OwnerGate } from './owner-gate';

export interface OwnerGateState {
  gate: OwnerGate;
  recheck: () => void;
}

export function useOwnerGate(): OwnerGateState {
  const [gate, setGate] = useState<OwnerGate>(() => resolveOwnerGate(peekMyMembership(), null));
  const [attempt, setAttempt] = useState(0);
  // الدخول والخروج بيغيروا صاحب الجلسة من غير إعادة تحميل، والبوابة لازم تتبعهم:
  // من غير كده المالك اللي دخل من شاشة الدخول كان لازم يعمل reload عشان يشوف التاب.
  const session = useSession();

  useEffect(() => {
    let alive = true;
    void runOwnerGate(
      {
        currentUserId,
        peek: peekMyMembership,
        // إعادة المحاولة اليدوية بتتخطى كاش الفشل (5 ثوانٍ) عشان الزرار يبقى له معنى.
        lookup: attempt === 0 ? lookupMyMembership : recheckMyMembership,
        readMemory: readOwnerMemory,
        writeMemory: writeOwnerMemory,
      },
      (next) => {
        if (alive) setGate(next);
      },
    );
    return () => {
      alive = false;
    };
  }, [attempt, session]);

  const recheck = useCallback(() => setAttempt((current) => current + 1), []);
  return { gate, recheck };
}
