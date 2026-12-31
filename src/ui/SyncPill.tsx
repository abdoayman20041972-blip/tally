import { useState } from 'react';
import { t } from '../i18n/ar';

export type SyncState =
  'online' | 'syncing' | 'offline' | 'review' | 'problem' | 'unconfigured' | 'signedOut';

export interface SyncPillProps {
  state: SyncState;
  /** null = العدد مش معروف (فشل قراءة الطابور)، مش صفر. */
  pendingCount?: number | null;
  /** عمليات مستنية قرار المالك — بتتحسب «معلّق» زي الرفع. */
  reviewCount?: number;
  /** دوسة على النقطة بتزامن دلوقتي. */
  onSync?: (() => Promise<void>) | undefined;
}

/** اللون بس: أخضر متزامن، أصفر فيه شغل جاري أو معلّق، أحمر مش متزامن. */
type Tone = 'ok' | 'busy' | 'down' | 'idle';

function toneOf(state: SyncState, count: number, unknown: boolean): Tone {
  if (state === 'online') return 'ok';
  if (state === 'syncing' || state === 'review') return 'busy';
  if (state === 'problem') return 'down';
  // أوفلاين وفيه حاجة مستنية الرفع = معلّق (أصفر)، وإلا مش متزامن (أحمر).
  if (state === 'offline') return unknown || count > 0 ? 'busy' : 'down';
  return 'idle';
}

/**
 * مؤشر المزامنة (29 ديسمبر): نقطة صغيرة بدل الشارة النصية.
 *
 * الحالة من اللون، والتفاصيل في `aria-label` و`title` — الهيدر يفضل نضيف.
 * الدوسة بتعمل مزامنة دلوقتي، وأثناءها بتلف النقطة صغيرة جانبها.
 */
export function SyncPill({ state, pendingCount = 0, reviewCount = 0, onSync }: SyncPillProps) {
  const [busy, setBusy] = useState(false);
  const unknown = pendingCount === null;
  const count = pendingCount ?? 0;
  const tone = toneOf(state, count, unknown);

  const description =
    state === 'online'
      ? t('syncOnline')
      : state === 'syncing'
        ? t('syncInProgress')
        : state === 'offline'
          ? unknown
            ? t('syncUnknown')
            : count > 0
              ? t('syncPending', { count })
              : t('syncOffline')
          : state === 'review'
            ? t('syncReview', { count: reviewCount })
            : state === 'problem'
              ? t('syncProblem')
              : state === 'signedOut'
                ? t('syncSignedOut')
                : t('syncNotConfigured');

  async function sync() {
    if (!onSync || busy) return;
    setBusy(true);
    try {
      await onSync();
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      className={`sync-dot sync-dot--${tone}`}
      onClick={() => void sync()}
      disabled={!onSync}
      title={`${description} — ${t('syncTapToSync')}`}
      aria-label={`${description} — ${t('syncTapToSync')}`}
      aria-busy={busy || state === 'syncing'}
    >
      <span className="sync-dot__dot" aria-hidden="true" />
      {busy ? <span className="sync-dot__spinner" aria-hidden="true" /> : null}
    </button>
  );
}
