import { useEffect, useRef, useSyncExternalStore } from 'react';
import { toastStore } from './toast-store';
import { t } from '../i18n/ar';

function useToastItems() {
  return useSyncExternalStore(toastStore.subscribe, toastStore.getItems, toastStore.getItems);
}

/**
 * التنبيهات السفلية (خطة 10.3 و9.3): كل تنبيه بيعلن نفسه بـ`role="status"`،
 * وبيقفل بعد مدته. أي إجراء (زي «رجّع») بيتنفذ مرة واحدة وبيقفل التنبيه.
 */
export function ToastHost() {
  const items = useToastItems();
  const armed = useRef(new Set<number>());

  useEffect(() => {
    for (const item of items) {
      if (item.durationMs <= 0 || armed.current.has(item.id)) continue;
      armed.current.add(item.id);
      window.setTimeout(() => {
        armed.current.delete(item.id);
        toastStore.dismiss(item.id);
      }, item.durationMs);
    }
  }, [items]);

  if (items.length === 0) return null;

  return (
    <div className="toast-host">
      {items.map((item) => (
        <div className={`toast toast--${item.tone}`} role="status" key={item.id}>
          <span className="toast__text">{item.text}</span>
          {item.actionLabel && item.onAction ? (
            <button
              type="button"
              className="toast__action"
              onClick={() => {
                item.onAction?.();
                toastStore.dismiss(item.id);
              }}
            >
              {item.actionLabel}
            </button>
          ) : null}
          <button
            type="button"
            className="toast__close"
            aria-label={t('toastClose')}
            onClick={() => toastStore.dismiss(item.id)}
          >
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
