/** حالة بوابة المالك في الواجهة: النتيجة المخزّنة فورًا، والتحقق بعدها. */
import { useCallback, useEffect, useState } from 'react';
import { lookupMyMembership, peekMyMembership } from '../../data/repos/membership';
import { ownerGate, type OwnerGate } from './owner-gate';

export interface OwnerGateState {
  gate: OwnerGate;
  recheck: () => void;
}

export function useOwnerGate(): OwnerGateState {
  const [gate, setGate] = useState<OwnerGate>(() => ownerGate(peekMyMembership()));
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    void lookupMyMembership().then((lookup) => {
      if (alive) setGate(ownerGate(lookup));
    });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const recheck = useCallback(() => setAttempt((current) => current + 1), []);
  return { gate, recheck };
}
