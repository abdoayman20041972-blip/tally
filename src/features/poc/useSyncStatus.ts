import { useEffect, useState } from 'react';
import { isSyncConfigured } from '../../infra/config';
import { getDb } from '../../data/db';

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
    const db = getDb();
    let cancelled = false;

    const read = async () => {
      try {
        const status = db.currentStatus;
        const stats = await db.getUploadQueueStats();
        if (cancelled) return;
        const failure = status?.uploadError ?? status?.downloadError ?? null;
        setView({
          connected: Boolean(status?.connected),
          hasSynced: Boolean(status?.hasSynced),
          pendingCount: stats.count,
          error: failure ? String(failure) : null,
        });
      } catch {
        if (!cancelled) setView((prev) => ({ ...prev, error: 'status-failed' }));
      }
    };

    const dispose = db.registerListener({
      statusChanged: () => void read(),
    });
    void read();

    return () => {
      cancelled = true;
      dispose();
    };
  }, []);

  return view;
}
