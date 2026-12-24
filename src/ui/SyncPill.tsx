import { t } from '../i18n/ar';

export type SyncState =
  'online' | 'syncing' | 'offline' | 'review' | 'problem' | 'unconfigured' | 'signedOut';

export interface SyncPillProps {
  state: SyncState;
  /** null = العدد مش معروف (فشل قراءة الطابور)، مش صفر. */
  pendingCount?: number | null;
  /** عمليات مستنية قرار المالك — بتتعرض في حالة «مراجعة». */
  reviewCount?: number;
  /** مفيش onClick = المؤشر للعرض بس (الكاشير ما لوش شاشة تفاصيل مزامنة). */
  onClick?: (() => void) | undefined;
}

const toneByState: Record<SyncState, string> = {
  online: 'success',
  syncing: 'success',
  offline: 'warning',
  review: 'warning',
  problem: 'danger',
  unconfigured: 'muted',
  signedOut: 'muted',
};

/**
 * مؤشر المزامنة — لا يختفي أبداً (خطة 7.5).
 * النص الظاهر قصير (سطر واحد على 390px)، والوصف الكامل في aria-label وفي التفاصيل.
 */
export function SyncPill({ state, pendingCount = 0, reviewCount = 0, onClick }: SyncPillProps) {
  const unknown = pendingCount === null;
  const count = pendingCount ?? 0;
  const label =
    state === 'online'
      ? t('syncShortOnline')
      : state === 'syncing'
        ? t('syncShortSyncing')
        : state === 'offline'
          ? unknown
            ? t('syncShortUnknown')
            : count > 0
              ? t('syncShortPending', { count })
              : t('syncShortOffline')
          : state === 'review'
            ? t('syncShortReview', { count: reviewCount })
            : state === 'problem'
              ? t('syncShortProblem')
              : state === 'signedOut'
                ? t('syncShortSignedOut')
                : t('syncShortUnconfigured');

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
            ? t('syncReview', { count })
            : state === 'problem'
              ? t('syncProblem')
              : state === 'signedOut'
                ? t('syncSignedOut')
                : t('syncNotConfigured');

  return (
    <button
      type="button"
      className={`sync-pill sync-pill--${toneByState[state]}`}
      onClick={onClick}
      title={description}
      aria-label={`${description} — ${t('syncDetails')}`}
    >
      <span className="sync-pill__dot" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
