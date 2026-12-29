/**
 * حذف عميل بلا حركة (0092) — مالك بس.
 *
 * النوع ده بيمسح الصف نهائيًا، وده الوحيد في البوابة اللي بيعمل كده. عشان كده
 * الكتابة المتفائلة هنا حذف محلي: العميل بيختفي من الشاشة في اللحظة، والسيرفر
 * بيفحص «مفيش فواتير ولا قيود» قبل ما يمسح. لو رفض، المصالحة بترجّع الصف من
 * لقطة `before_json` (شوف `restoreRow` في `reconcile.ts`) — من غير كده العميل
 * كان هيفضل غايب عن الشاشة والسيرفر لسه شايفه.
 *
 * `touched` مش معرّفة بقصد: كل الأعمدة في اللقطة هي اللي بترجع الصف.
 */
import type { OpSpec } from './types';
import { safeTable } from './types';
import { text } from './helpers';

const deleteCustomer: OpSpec = {
  kind: 'delete_customer',
  tables: ['customers'],
  reinsertOnRestore: true,
  payload: (values) => {
    const customerId = text(values.customer_id);
    if (!customerId) return null;
    return { customer_id: customerId };
  },
  targets: async (_tx, values) => [{ table: 'customers', id: String(values.customer_id) }],
  apply: async (tx, _values, targets) => {
    for (const target of targets) {
      if (!safeTable(target.table)) continue;
      await tx.execute(`DELETE FROM ${target.table} WHERE id = ?`, [target.id]);
    }
  },
};

export const CUSTOMER_DELETE_SPECS: OpSpec[] = [deleteCustomer];
