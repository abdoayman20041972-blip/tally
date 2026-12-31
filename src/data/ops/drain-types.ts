/** أنواع الطابور المشتركة — مقسومة من `ops-upload` عشان الملف يفضل تحت الـ300 سطر. */
import type { PendingOp, QueueDb } from '../repos/pending-ops';

export interface OpRpcResult {
  data?: unknown;
  error?: unknown;
  status?: number;
}

export interface DrainDeps {
  db: QueueDb;
  /** نداء `apply_operation` — بيتحقن في الاختبارات. */
  call: (payload: Record<string, unknown>) => Promise<OpRpcResult>;
  /** رقم جديد لفاتورة اتصل رقمها — بيتحقن في الاختبارات (بيقرا عدّاد الجهاز). */
  resequence?: (op: PendingOp) => Promise<Record<string, unknown> | null>;
}

export interface DrainResult {
  applied: number;
  rejected: number;
  review: number;
  failed: number;
  /** عمليات اتاخدلها رقم جديد بدل الرفض. */
  resequenced: number;
  /** عمليات مستنية الأب (شراء/مورد) ترفع الأول — مش فشل. */
  pendingParent: number;
  remaining: number;
}
