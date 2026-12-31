/**
 * الدفعة اللي بتوصل قبل الشراء بتاعها (بند 2).
 *
 * في محل بيشتغل أوفلاين، الكاشير بيسجّل شراء وبعدها بدقايق بيسجّل دفعة عليه.
 * لو الدفعة اترفعت قبل الشراء، السيرفر بيرد `not_found` — وده مش خطأ مستخدم،
 * الأب لسه في الطابور. العملية بتفضل `queued` بعلامة `pending_parent` وبتتحاول
 * تاني مع كل دورة رفع، لحد ما الأب ينزل.
 *
 * لو عدّى 24 ساعة والأب ما وصلش، العلامة بتتشال والعملية بترجع رفض عادي
 * وبتظهر في «فشل رفعه» — عشان صاحب المحل يعرف إن فيه حاجة عالقة، مش تفضل
 * مستنية للأبد في صمت.
 */

/** المهلة اللي بعدها العملية المعلّقة بتتحوّل لتنبيه. */
export const PENDING_PARENT_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * كود الرفض اللي بيوصل للمستخدم بعد المهلة. مش `not_found` العام: الشاشة
 * بتعرف من الكود ده إن فيه قرار مطلوب (سجّلها دفعة غير مربوطة، أو اربطها بشراء).
 */
export const PENDING_PARENT_REASON = 'pending_parent_expired';

/** الحقول اللي بتشاور على الأب في حمولة كل نوع. */
const PARENT_FIELDS: Record<string, readonly string[]> = {
  record_purchase: ['supplier_id'],
  edit_purchase: ['purchase_id', 'supplier_id'],
  void_purchase: ['purchase_id'],
  record_supplier_payment: ['purchase_id', 'supplier_id'],
  edit_supplier_payment: ['payment_id'],
  void_supplier_payment: ['payment_id'],
  adjust_supplier_debt: ['supplier_id'],
  record_supplier_opening_balance: ['supplier_id'],
};

/** الحقول اللي في الحمولة فعلًا (مش null ومش فاضية) لنوع معيّن. */
export function parentFields(kind: string, payload: Record<string, unknown>): string[] {
  const fields = PARENT_FIELDS[kind];
  if (!fields) return [];
  return fields.filter((field) => {
    const value = payload[field];
    return typeof value === 'string' && value !== '';
  });
}

/** `not_found` على عملية ليها أب = استنى الأب، مش رفض. */
export function isPendingParent(
  kind: string,
  payload: Record<string, unknown>,
  reason: string | null,
): boolean {
  if (reason !== 'not_found') return false;
  return parentFields(kind, payload).length > 0;
}

/** عدّت المهلة؟ التاريخ اللي مش مفهوم بيتعامل كأنه عدّى (ما نعلّقش للأبد). */
export function pendingParentExpired(createdAt: string, nowMs: number): boolean {
  const created = Date.parse(createdAt);
  if (!Number.isFinite(created)) return true;
  return nowMs - created >= PENDING_PARENT_TTL_MS;
}
