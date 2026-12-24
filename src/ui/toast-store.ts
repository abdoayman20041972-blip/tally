/** مخزن التنبيهات السفلية (خطة 10.3) — نقي ومستقل عن React عشان يتختبر. */
export type ToastTone = 'info' | 'success' | 'warning' | 'danger';

export interface ToastOptions {
  tone?: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
  /** مدة العرض بالمللي ثانية. صفر = ما يقفلش لوحده. */
  durationMs?: number;
}

export interface ToastItem {
  id: number;
  text: string;
  tone: ToastTone;
  actionLabel: string | null;
  onAction: (() => void) | null;
  durationMs: number;
}

export interface ToastStore {
  push: (text: string, options?: ToastOptions) => number;
  dismiss: (id: number) => void;
  clear: () => void;
  subscribe: (listener: () => void) => () => void;
  getItems: () => ToastItem[];
}

const DEFAULT_DURATION_MS = 6000;

/** أقصى عدد ظاهر في نفس الوقت؛ الأقدم بيتشال عشان الشاشة ما تتغطاش. */
export function createToastStore(limit = 3): ToastStore {
  let items: ToastItem[] = [];
  let nextId = 1;
  const listeners = new Set<() => void>();

  function emit() {
    for (const listener of listeners) listener();
  }

  return {
    push(text, options) {
      const id = nextId++;
      const item: ToastItem = {
        id,
        text,
        tone: options?.tone ?? 'info',
        actionLabel: options?.actionLabel ?? null,
        onAction: options?.onAction ?? null,
        durationMs: options?.durationMs ?? DEFAULT_DURATION_MS,
      };
      items = [...items, item].slice(-Math.max(1, limit));
      emit();
      return id;
    },
    dismiss(id) {
      const next = items.filter((item) => item.id !== id);
      if (next.length === items.length) return;
      items = next;
      emit();
    },
    clear() {
      if (items.length === 0) return;
      items = [];
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getItems() {
      return items;
    },
  };
}

export const toastStore = createToastStore();

export function showToast(text: string, options?: ToastOptions): number {
  return toastStore.push(text, options);
}
