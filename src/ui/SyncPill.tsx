import { t } from '../i18n/ar';

export type SyncState =
  'online' | 'syncing' | 'offline' | 'review' | 'problem' | 'unconfigured' | 'signedOut';

export interface SyncPillProps {
  state: SyncState;
  pendingCount?: number;
  onClick?: () => void;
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

/** مؤشر المزامنة — لا يختفي أبداً (خطة 7.5). */
export function SyncPill({ state, pendingCount = 0, onClick }: SyncPillProps) {
  const label =
    state === 'online'
      ? t('syncOnline')
      : state === 'syncing'
        ? t('syncInProgress')
        : state === 'offline'
          ? pendingCount > 0
            ? t('syncPending', { count: pendingCount })
            : t('syncOffline')
          : state === 'review'
            ? t('syncReview', { count: pendingCount })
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
      title={t('syncDetails')}
    >
      <span className="sync-pill__dot" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
