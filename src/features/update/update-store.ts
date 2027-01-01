/**
 * حالة تحديث التطبيق في مكان واحد: شريط `App.tsx` هو اللي بيعرف من
 * `useRegisterSW` إن فيه نسخة جديدة، والإعدادات بتقرا نفس الحالة عشان تعرض
 * الصف الدايم (طلب المستخدم، 1 يناير 2027) — مش تخمين من نسخة تانية.
 */
import { useSyncExternalStore } from 'react';

export interface UpdateState {
  /** فيه نسخة جديدة مستنية — زرار «تحديث الآن» بيتفتح. */
  available: boolean;
  /** تفعيل النسخة الجديدة: نفس اللي زر الشريط بيعمله. */
  apply: () => void;
}

const idle: UpdateState = { available: false, apply: () => undefined };
let state: UpdateState = idle;
const listeners = new Set<() => void>();

export function setUpdateState(next: UpdateState): void {
  state = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function snapshot(): UpdateState {
  return state;
}

export function useUpdateState(): UpdateState {
  return useSyncExternalStore(subscribe, snapshot);
}
