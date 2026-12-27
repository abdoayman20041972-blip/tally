/**
 * شكل كارت «آخر نسخة احتياطية» (خطة المرحلة 7، بند 5) — دالة نقية عشان الحالات
 * تتختبر من غير شاشة ولا شبكة.
 *
 * ثلاث حالات بس، وكل واحدة ليها نص مختلف:
 *   - نجحت: التاريخ والحالة.
 *   - فشلت: التاريخ والسبب (لو محفوظ).
 *   - مفيش صف أو الاستعلام فشل: «مش معروفة دلوقتي» — مش «آخر نسخة نجحت».
 *
 * الحالة التالتة هي المهمة: عرض صف قديم كأنه حالته الحالية هو اللي بيطمّن
 * المالك على نسخة مش موجودة.
 */
export interface BackupRunRow {
  status: string;
  ran_at: string;
  release_tag: string | null;
  error: string | null;
}

export type BackupCardState =
  | { kind: 'success'; at: string; releaseTag: string | null }
  | { kind: 'failed'; at: string; error: string | null }
  | { kind: 'unknown' };

export function backupCardState(row: BackupRunRow | null | undefined): BackupCardState {
  if (!row || typeof row.ran_at !== 'string' || row.ran_at === '') return { kind: 'unknown' };
  if (row.status === 'success') {
    return { kind: 'success', at: row.ran_at, releaseTag: row.release_tag ?? null };
  }
  // أي حالة غير `success` بتتعرض فشل: الدالة على السيرفر بترفض غير الاثنين،
  // وأي قيمة تانية (صف قديم أو تعديل يدوي) مش دليل نجاح.
  return { kind: 'failed', at: row.ran_at, error: row.error ?? null };
}

/** التاريخ للعرض بتوقيت القاهرة بصيغة ثابتة (مش صيغة الجهاز). */
export function backupStamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-GB', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}
