import { useEffect, useState } from 'react';
import { isSyncConfigured } from '../../infra/config';
import {
  readPendingUploadCount,
  readSyncStatus,
  watchSyncStatus,
} from '../../data/repos/sync-status';
import { hasSession, watchSession } from '../../data/repos/session';
import { readUploadLevel, watchUploadLevel } from '../../data/sync-signal';

export interface SyncStatusView {
  /** فيه جلسة مسجّلة على الجهاز. من غيرها الشارة «مش داخل» مش «جاري المزامنة». */
  signedIn: boolean;
  connected: boolean;
  hasSynced: boolean;
  /** عدد المعلّق، أو null لو القراءة فشلت — ما بيتحسبش صفر. */
  pendingCount: number | null;
  error: string | null;
  /** آخر فشل رفع كان شبكة/سيرفر مؤقت: الشارة ما تبقاش «مشكلة». */
  transient: boolean;
}

/** حالة المزامنة للـ SyncPill (خطة 7.5). */
export function useSyncStatus(): SyncStatusView {
  const [view, setView] = useState<SyncStatusView>({
    signedIn: false,
    connected: false,
    hasSynced: false,
    pendingCount: 0,
    error: null,
    transient: false,
  });

  useEffect(() => {
    if (!isSyncConfigured()) return;
    let cancelled = false;

    const read = async () => {
      try {
        const status = readSyncStatus();
        const pendingCount = await readPendingUploadCount();
        if (cancelled) return;
        setView((prev) => ({
          ...prev,
          connected: status.connected,
          hasSynced: status.hasSynced,
          pendingCount,
          error: status.error,
          transient: readUploadLevel() === 'transient',
        }));
      } catch {
        if (!cancelled) setView((prev) => ({ ...prev, error: 'status-failed' }));
      }
    };

    void hasSession().then((signedIn) => {
      if (!cancelled) setView((prev) => ({ ...prev, signedIn }));
    });
    const disposeSession = watchSession((signedIn) => {
      if (!cancelled) setView((prev) => ({ ...prev, signedIn }));
    });
    const dispose = watchSyncStatus(() => void read());
    const disposeSignal = watchUploadLevel(() => void read());
    void read();

    return () => {
      cancelled = true;
      dispose();
      disposeSignal();
      disposeSession();
    };
  }, []);

  return view;
}
