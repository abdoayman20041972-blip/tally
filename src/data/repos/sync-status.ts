/**
 * حالة المزامنة للواجهة (خطة 7.5): الشارة وشاشة التفاصيل بيقروا من هنا
 * بدل ما يمسكوا قاعدة الجهاز بنفسهم.
 */
import { getDb } from '../db';
import { pendingOpCountOrMissing } from './pending-ops';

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

/** قارئين عدد المعلّق: طابور `ps_crud` وطابور `pending_ops`. */
export interface PendingWorkReaders {
  crud: () => Promise<number>;
  ops: () => Promise<number>;
}

/**
 * مجموع الشغل المستني الرفع من الطابورين، أو null لو قراءة فشلت.
 *
 * الطابورين لازم يتجمعوا: `ps_crud` فيه الكتابات على الجداول المتزامنة، و
 * `pending_ops` فيه عمليات المرحلة 2. أنواع الإنشاء (صنف، عميل، ترتيب، رصيد
 * افتتاحي) مالهاش صف في `ps_crud` خالص، فعدّ `ps_crud` لوحده كان بيقول «مفيش
 * معلّق» والطابور مليان — يعني خروج ومسح وتصفير بيضيّعوا شغل (مراجعة جيمناي
 * هليوم، حرج-1).
 */
export async function countPendingWork(readers: PendingWorkReaders): Promise<number | null> {
  try {
    const [crud, ops] = await Promise.all([readers.crud(), readers.ops()]);
    return crud + ops;
  } catch {
    return null;
  }
}

/**
 * عدد العمليات المستنية الرفع — بيحدد إذا كان الخروج مسموح (خطة 8.5).
 * بيرجّع null لو القراءة فشلت: «مش عارف» مش معناها «مفيش معلّق»، فالخروج العادي
 * بيتقفل، والمخرج «المسح القسري» في تفاصيل المزامنة.
 */
export async function readPendingUploadCount(): Promise<number | null> {
  return countPendingWork({
    crud: async () => (await getDb().getUploadQueueStats()).count,
    ops: pendingOpCountOrMissing,
  });
}

/** بيربط مستمع بتغيّر حالة المزامنة، وبيرجّع دالة الفك. */
export function watchSyncStatus(listener: () => void): () => void {
  return getDb().registerListener({ statusChanged: listener });
}
