import { useEffect, useState } from 'react';
import { isSyncConfigured } from '../../infra/config';
import {
  readPendingUploadCount,
  readSyncStatus,
  watchSyncStatus,
} from '../../data/repos/sync-status';
import { hasSession, watchSession } from '../../data/repos/session';
import { readUploadLevel, watchUploadLevel } from '../../data/sync-signal';
import { listPendingReviews } from '../../data/repos/pending-ops';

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
  /** فشل محتاج تدخّل (صف مرفوض، بيانات غلط) — مش شبكة. */
  problem: boolean;
  /** عمليات مستنية قرار المالك على الجهاز. */
  reviewCount: number;
}

/** عدد العمليات المستنية قرار المالك؛ قراءة فاشلة = صفر (الشارة مش حارس). */
async function countReviewOps(): Promise<number> {
  try {
    return (await listPendingReviews()).length;
  } catch {
    return 0;
  }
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
    problem: false,
    reviewCount: 0,
  });

  useEffect(() => {
    if (!isSyncConfigured()) return;
    let cancelled = false;

    const read = async () => {
      try {
        const status = readSyncStatus();
        const pendingCount = await readPendingUploadCount();
        const reviewCount = await countReviewOps();
        if (cancelled) return;
        const level = readUploadLevel();
        setView((prev) => ({
          ...prev,
          connected: status.connected,
          hasSynced: status.hasSynced,
          pendingCount,
          error: status.error,
          transient: level === 'transient',
          problem: level === 'problem',
          reviewCount,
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
