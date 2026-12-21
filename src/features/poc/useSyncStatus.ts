import { useEffect, useState } from 'react';
import { isSyncConfigured } from '../../infra/config';
import {
  readPendingUploadCount,
  readSyncStatus,
  watchSyncStatus,
} from '../../data/repos/sync-status';

export interface SyncStatusView {
  connected: boolean;
  hasSynced: boolean;
  pendingCount: number;
  error: string | null;
}

/** حالة المزامنة للـ SyncPill (خطة 7.5). */
export function useSyncStatus(): SyncStatusView {
  const [view, setView] = useState<SyncStatusView>({
    connected: false,
    hasSynced: false,
    pendingCount: 0,
    error: null,
  });

  useEffect(() => {
    if (!isSyncConfigured()) return;
    let cancelled = false;

    const read = async () => {
      try {
        const status = readSyncStatus();
        const pendingCount = await readPendingUploadCount();
        if (cancelled) return;
        setView({
          connected: status.connected,
          hasSynced: status.hasSynced,
          pendingCount: pendingCount ?? 0,
          error: status.error,
        });
      } catch {
        if (!cancelled) setView((prev) => ({ ...prev, error: 'status-failed' }));
      }
    };

    const dispose = watchSyncStatus(() => void read());
    void read();

    return () => {
      cancelled = true;
      dispose();
    };
  }, []);

  return view;
}
