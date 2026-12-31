/**
 * سجل أنواع المرحلة 3 على البوابة (بند 2): التجميع والمصالحة.
 *
 * المصدر الملزم `supabase/migrations/0048_phase3_validate.sql` (مفاتيح مغلقة)
 * و`0049_phase3_sale_precheck.sql` (فحوص الحالة). الملفات:
 *   specs-sale-lines    — فتح الفاتورة والأسطر وعميلها
 *   specs-sale-status   — الملاحظة والاستلام والإلغاء
 *   specs-sale-finalize — الإتمام وأثره الكامل
 *   specs-collect       — التحصيل والتصحيح وإلغاء التحصيل
 *   specs-sales-shared  — الكتابة المحلية وزيادة rev
 *
 * الكتابة المتفائلة بتزوّد `sales.rev` بواحد زي السيرفر بالحرف.
 * `void_collection` مالهاش صف متفائل: معرّف القيد العكسي على السيرفر.
 */
import type { OpSpec, OpTarget, OpTx } from './types';
import { text, updateRow } from './helpers';
import { SALE_LINE_SPECS } from './specs-sale-lines';
import { SALE_STATUS_SPECS } from './specs-sale-status';
import { FINALIZE_SPECS } from './specs-sale-finalize';
import { COLLECT_SPECS } from './specs-collect';

/** شكل `current` الراجع مع review للفواتير: بيتطبق على أعمدة الفاتورة بس. */
async function restoreSale(
  tx: OpTx,
  current: Record<string, unknown>,
  targets: OpTarget[],
): Promise<void> {
  const id = text(current.id);
  if (!id) return;
  const columns: Record<string, unknown> = {};
  for (const name of [
    'status',
    'rev',
    'total',
    'paid_cash',
    'on_credit',
    'customer_id',
    'note',
    'business_date',
    'owner_device_code',
    'taken_over_by',
    'taken_over_at',
    'finalized_at',
  ]) {
    if (name in current) columns[name] = current[name];
  }
  if (Object.keys(columns).length > 0) await updateRow(tx, 'sales', id, columns);
  // المصالحة على الصفوف التانية (دفعة/قيد) بتتم من `before_json` في reconcile.
  void targets;
}

const ALL: OpSpec[] = [
  ...SALE_LINE_SPECS,
  ...SALE_STATUS_SPECS,
  ...FINALIZE_SPECS,
  ...COLLECT_SPECS,
];

export const SALES_SPECS: OpSpec[] = ALL.map((spec) => ({
  ...spec,
  restoreCurrent: spec.restoreCurrent ?? restoreSale,
  // أنواع البيع هي اللي بتعمل صفوف جديدة (دفعة/قيد/سطر) متفائلة على الجهاز.
  dropCreated: true,
}));
