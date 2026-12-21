/**
 * حالة المزامنة للواجهة (خطة 7.5): الشارة وشاشة التفاصيل بيقروا من هنا
 * بدل ما يمسكوا قاعدة الجهاز بنفسهم.
 */
import { getDb } from '../db';

export interface SyncStatusSnapshot {
  connected: boolean;
  hasSynced: boolean;
  /** وقت آخر مزامنة بصيغة ISO، أو null. */
  lastSyncedAt: string | null;
  error: string | null;
}

function toIso(value: unknown): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value as string);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function readSyncStatus(): SyncStatusSnapshot {
  const status = getDb().currentStatus;
  const failure = status?.uploadError ?? status?.downloadError ?? null;
  return {
    connected: Boolean(status?.connected),
    hasSynced: Boolean(status?.hasSynced),
    lastSyncedAt: toIso(status?.lastSyncedAt),
    error: failure ? String(failure) : null,
  };
}

/** عدد العمليات المستنية الرفع — بيحدد إذا كان الخروج مسموح (خطة 8.5). */
export async function readPendingUploadCount(): Promise<number> {
  try {
    const stats = await getDb().getUploadQueueStats();
    return stats.count;
  } catch {
    return 0;
  }
}

/** بيربط مستمع بتغيّر حالة المزامنة، وبيرجّع دالة الفك. */
export function watchSyncStatus(listener: () => void): () => void {
  return getDb().registerListener({ statusChanged: listener });
}

/** مسح كل بيانات الجهاز. clearLocal=false بيسيب العداد وبيانات الجهاز المحلية. */
export async function clearDeviceData(options: { clearLocal: boolean }): Promise<void> {
  await getDb().disconnectAndClear({ clearLocal: options.clearLocal });
}
