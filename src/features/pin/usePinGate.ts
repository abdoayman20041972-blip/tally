/** ربط متجر القفل بالواجهة (خطة 8.4). */
import { useSyncExternalStore } from 'react';
import {
  applyOwnerReset,
  getSnapshot,
  lockNow,
  markUnlocked,
  refreshPin,
  subscribe,
  submitPin,
  syncPinOwner,
  type GateState,
  type SubmitOutcome,
} from './gate-store';

export type { GateState, SubmitOutcome };

export interface PinGate {
  state: GateState;
  hasPin: boolean;
  attempts: { wrong: number; lockedUntil: number };
  submit(pin: string): Promise<SubmitOutcome>;
  lock(): void;
  refresh(): void;
  markUnlocked(): void;
  syncOwner(userId: string | null): void;
  applyOwnerReset(pinResetAt: string | null): void;
}

export function usePinGate(): PinGate {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return {
    state: snapshot.state,
    hasPin: snapshot.hasPin,
    attempts: snapshot.attempts,
    submit: submitPin,
    lock: lockNow,
    refresh: refreshPin,
    markUnlocked,
    syncOwner: syncPinOwner,
    applyOwnerReset,
  };
}
