/**
 * حالة قفل الجهاز — متجر واحد مشترك (خطة 8.4).
 *
 * كل مسار بيعمل mount لحارس جديد، فالحالة لازم تكون بره الـhook: متجر صغير
 * بيتقرا بـuseSyncExternalStore. قبل كده كل نسخة من usePinGate كان ليها
 * tick لوحدها، فالقفل اليدوي كان بيتأخر لحد 30 ثانية (مراجعة ميوز 8، 2.2)،
 * ومنطق النشاط كان بيفتح الشاشة لوحده (2.1).
 */
import {
  clearPin,
  readAttempts,
  readIdleOverride,
  readPin,
  verifyPin,
  writeAttempts,
} from '../../data/repos/pin';
import type { PinRecord } from '../../data/repos/pin';
import {
  isLocked,
  normalizePin,
  registerFailure,
  registerSuccess,
  ownerResetPin,
  shouldAskForPin,
  type AttemptState,
} from '../../domain/pin';

export type GateState = 'open' | 'locked';
export type SubmitOutcome = 'ok' | 'wrong' | 'locked';

export interface GateSnapshot {
  state: GateState;
  hasPin: boolean;
  attempts: AttemptState;
  record: PinRecord | null;
}

const TICK_MS = 15_000;

let record: PinRecord | null = readPin();
let attempts: AttemptState = readAttempts();
let unlockedAt: number | null = null;
let manualLock = false;

function compute(): GateSnapshot {
  const ask =
    record !== null &&
    shouldAskForPin({
      hasPin: true,
      unlockedAt,
      // مدة الخمول من الإعدادات لو المستخدم غيّرها بعد إنشاء الـPIN.
      idleMinutes: readIdleOverride() ?? record.idleMinutes,
      now: Date.now(),
      locked: manualLock,
    });
  return { state: ask ? 'locked' : 'open', hasPin: record !== null, attempts, record };
}

let snapshot: GateSnapshot = compute();
const listeners = new Set<() => void>();

function publish(): void {
  snapshot = compute();
  for (const listener of listeners) listener();
}

/** النشاط بيتحسب بس والتطبيق مفتوح — اللمس على شاشة القفل مش نشاط. */
function touch(): void {
  if (snapshot.state !== 'open') return;
  unlockedAt = Date.now();
}

let tracking = false;

function startTracking(): void {
  if (tracking || typeof window === 'undefined') return;
  tracking = true;
  window.addEventListener('pointerdown', touch, true);
  window.addEventListener('keydown', touch, true);
  window.addEventListener('touchstart', touch, true);
  window.setInterval(publish, TICK_MS);
  document.addEventListener('visibilitychange', publish);
}

export function subscribe(listener: () => void): () => void {
  startTracking();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSnapshot(): GateSnapshot {
  return snapshot;
}

export function refreshPin(): void {
  record = readPin();
  attempts = readAttempts();
  publish();
}

export async function submitPin(pin: string): Promise<SubmitOutcome> {
  const now = Date.now();
  if (isLocked(attempts, now)) return 'locked';

  const ok = await verifyPin(normalizePin(pin));
  if (ok) {
    attempts = registerSuccess();
    writeAttempts(attempts);
    manualLock = false;
    unlockedAt = Date.now();
    publish();
    return 'ok';
  }

  attempts = registerFailure(attempts, now);
  writeAttempts(attempts);
  publish();
  return isLocked(attempts, now) ? 'locked' : 'wrong';
}

export function lockNow(): void {
  manualLock = true;
  unlockedAt = null;
  publish();
}

/** بعد ما المستخدم يعمل PIN بنفسه — مش منطقي نطلبها منه على طول. */
export function markUnlocked(): void {
  manualLock = false;
  unlockedAt = Date.now();
  publish();
}

/**
 * سجل PIN بتاع حساب تاني على نفس الجهاز ما يحبسش الحساب الحالي (2.4):
 * لو المستخدم الحالي مش صاحب السجل، بنمسحه.
 */
export function syncPinOwner(userId: string | null): void {
  if (!record || !userId) return;
  if (record.userId === userId) return;
  clearPin();
  record = null;
  attempts = { wrong: 0, lockedUntil: 0 };
  manualLock = false;
  unlockedAt = null;
  publish();
}

/**
 * `reset_pin` من المالك: لو الجهاز شايل PIN أقدم من طلب الإلغاء، بنمسحه
 * وبنطلب PIN جديد (مراجعة 8، 1.3).
 */
export function applyOwnerReset(pinResetAt: string | null): void {
  if (!record) return;
  // المقارنة بالقيمة اللي اتخدت وقت إنشاء الـPIN، مش بساعة الجهاز.
  const changed = (record.resetAt ?? null) !== (pinResetAt ?? null);
  if (!changed && !ownerResetPin(record.createdAt, pinResetAt)) return;
  clearPin();
  record = null;
  attempts = { wrong: 0, lockedUntil: 0 };
  manualLock = false;
  unlockedAt = null;
  publish();
}

/** للاختبارات. */
export function resetGateForTests(): void {
  record = null;
  attempts = { wrong: 0, lockedUntil: 0 };
  unlockedAt = null;
  manualLock = false;
  snapshot = compute();
}
