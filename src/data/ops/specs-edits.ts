/**
 * أنواع المرحلة 4 على البوابة (بند 1 و2): تعديل فاتورة، إلغاء فاتورة، إلغاء
 * تحصيل، تغيير عميل، مسامحة دين.
 *
 * العقد الملزم في `supabase/migrations/0076_phase4_edit_contract.sql`، والمفاتيح
 * هنا هي نفس مفاتيحه بالحرف. `tests/unit/op-contract-parity.test.ts` بيقارن
 * الاتنين، فأي انحراف بيرجع أحمر على CI.
 *
 * الكتابة المحلية: sales + sale_lines + pending_ops في معاملة واحدة (البوابة
 * بتفتحها). صفوف `sale_payments` و`customer_ledger` بيكتبها السيرفر بمعرّفاتها،
 * وبتنزل بالمزامنة — نفس قاعدة `record_opening_balance` في المرحلة 2: لو
 * كتبناها محليًا بمعرّف محلي، وصل صف السيرفر تاني وبقى عندنا قيدين لنفس الحركة.
 */
import type { OpSpec } from './types';
import { num, text, updateRow } from './helpers';
import { EDIT_TOTAL_MAX, FORGIVE_REASON_MAX, FORGIVE_REASON_MIN, piastres } from './limits';
import { lineTotal } from '../../domain/edit';
import { dependsOn, readLines, readSnapshot, restoreTables, settleOf } from './edits-shared';

const editSale: OpSpec = {
  kind: 'edit_sale',
  tables: ['sales', 'sale_lines', 'sale_payments', 'customer_ledger'],
  payload: (values) => {
    const saleId = text(values.saleId);
    const snapshot = readSnapshot(values.baseSnapshot);
    const lines = readLines(values.lines);
    const total = num(values.total);
    const paid = num(values.paidCash);
    const credit = num(values.onCredit);
    if (!saleId || !snapshot || !lines) return null;
    if (total === null || paid === null || credit === null) return null;
    if (!piastres(total, 0, EDIT_TOTAL_MAX) || !piastres(paid, 0, EDIT_TOTAL_MAX)) return null;
    if (!piastres(credit, 0, EDIT_TOTAL_MAX)) return null;
    if (total !== paid + credit) return null;
    return {
      sale_id: saleId,
      device_code: text(values.deviceCode),
      base_rev: num(values.baseRev),
      base_snapshot: snapshot,
      lines: lines.map((line) => ({
        line_id: line.lineId,
        product_id: line.productId,
        qty: line.qty,
        unit: line.unit,
        price: line.price,
        original_price: line.originalPrice,
        removed: line.removed,
      })),
      total,
      customer_id: text(values.customerId),
      paid_cash: paid,
      on_credit: credit,
      settle: settleOf(values.settle),
      refund_amount: num(values.refundAmount) ?? 0,
      reason: text(values.reason),
      depends_on: dependsOn(values.dependsOn),
    };
  },
  targets: async (_tx, values) => {
    const lines = readLines(values.lines) ?? [];
    return [
      { table: 'sales', id: String(values.saleId) },
      ...lines.map((line) => ({ table: 'sale_lines', id: line.lineId })),
    ];
  },
  apply: async (tx, values) => {
    const saleId = String(values.saleId);
    const lines = readLines(values.lines) ?? [];
    const paid = num(values.paidCash) ?? 0;
    const credit = num(values.onCredit) ?? 0;
    const total = num(values.total) ?? 0;
    const existing = new Set(
      (
        await tx.getAll<{ id: string }>('SELECT id FROM sale_lines WHERE sale_id = ?', [saleId])
      ).map((row) => row.id),
    );
    // (م-14) السطر الجديد كان بيتكتب ناقص shop_id وname_snapshot وprice_overridden،
    // فالصف المتفائل ما بيطابقش شكل صف السيرفر (وschema-parity بيمسك الغياب ده).
    const saleRow = await tx.getOptional<{ shop_id: string }>(
      'SELECT shop_id FROM sales WHERE id = ?',
      [saleId],
    );
    const shopId = saleRow?.shop_id ?? null;
    for (const line of lines) {
      const amount = lineTotal(line.unit, line.qty, line.price);
      const removedAt = line.removed ? new Date().toISOString() : null;
      if (existing.has(line.lineId)) {
        await updateRow(tx, 'sale_lines', line.lineId, {
          qty: line.qty,
          unit: line.unit,
          price_snapshot: line.price,
          line_total: amount,
          removed_at: removedAt,
        });
      } else {
        const product = line.productId
          ? await tx.getOptional<{ name: string }>('SELECT name FROM products WHERE id = ?', [
              line.productId,
            ])
          : null;
        await tx.execute(
          `INSERT OR REPLACE INTO sale_lines
             (id, shop_id, sale_id, product_id, name_snapshot, unit, qty,
              original_price_snapshot, price_snapshot, price_overridden, line_total, removed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            line.lineId,
            shopId,
            saleId,
            line.productId,
            product?.name ?? '',
            line.unit,
            line.qty,
            line.originalPrice,
            line.price,
            line.price !== line.originalPrice ? 1 : 0,
            amount,
            removedAt,
          ],
        );
      }
    }
    await updateRow(tx, 'sales', saleId, {
      total,
      paid_cash: paid,
      on_credit: credit,
      customer_id: text(values.customerId),
    });
  },
  // أعمدة الفاتورة وأعمدة السطور اللي التعديل بيكتبها. السطور كانت ناقصة، فمسار
  // المصالحة بـ`before_json` كان بيرجّع الفاتورة وبس ويسيب الكميات والأسعار
  // المتفائلة (مراجعة ميوز، عالي-11).
  touched: () => [
    'total',
    'paid_cash',
    'on_credit',
    'customer_id',
    'qty',
    'unit',
    'price_snapshot',
    'line_total',
    'removed_at',
    'removed_by',
    'price_overridden',
    'price_overridden_at',
    'price_overridden_by',
  ],
  restoreCurrent: async (tx, current) => restoreTables(tx, current),
};

const voidSale: OpSpec = {
  kind: 'void_sale',
  tables: ['sales', 'sale_payments', 'customer_ledger'],
  payload: (values) => {
    const saleId = text(values.saleId);
    const snapshot = readSnapshot(values.baseSnapshot);
    if (!saleId || !snapshot) return null;
    return {
      sale_id: saleId,
      device_code: text(values.deviceCode),
      base_rev: num(values.baseRev),
      base_snapshot: snapshot,
      settle: settleOf(values.settle),
      refund_amount: num(values.refundAmount) ?? 0,
      reason: text(values.reason),
      depends_on: dependsOn(values.dependsOn),
    };
  },
  targets: async (_tx, values) => [{ table: 'sales', id: String(values.saleId) }],
  apply: async (tx, values) => {
    await updateRow(tx, 'sales', String(values.saleId), {
      status: 'void',
      voided_at: new Date().toISOString(),
    });
  },
  touched: () => ['status', 'voided_at'],
  restoreCurrent: async (tx, current) => restoreTables(tx, current),
};

const changeCustomer: OpSpec = {
  kind: 'change_customer',
  tables: ['sales', 'customer_ledger'],
  payload: (values) => {
    const saleId = text(values.saleId);
    const snapshot = readSnapshot(values.baseSnapshot);
    const customerId = text(values.customerId);
    if (!saleId || !snapshot || !customerId) return null;
    return {
      sale_id: saleId,
      device_code: text(values.deviceCode),
      base_rev: num(values.baseRev),
      base_snapshot: snapshot,
      customer_id: customerId,
      settle: settleOf(values.settle),
      refund_amount: num(values.refundAmount) ?? 0,
      reason: text(values.reason),
      depends_on: dependsOn(values.dependsOn),
    };
  },
  targets: async (_tx, values) => [{ table: 'sales', id: String(values.saleId) }],
  apply: async (tx, values) => {
    await updateRow(tx, 'sales', String(values.saleId), {
      customer_id: text(values.customerId),
    });
  },
  touched: () => ['customer_id'],
  restoreCurrent: async (tx, current) => restoreTables(tx, current),
};

const voidCollection: OpSpec = {
  kind: 'void_collection',
  tables: ['customer_ledger'],
  payload: (values) => {
    const entryId = text(values.entryId);
    if (!entryId) return null;
    return {
      entry_id: entryId,
      device_code: text(values.deviceCode),
      reason: text(values.reason),
      depends_on: dependsOn(values.dependsOn),
    };
  },
  targets: async (_tx, values) => [{ table: 'customer_ledger', id: String(values.entryId) }],
  apply: async () => {
    // القيد العكسي بيكتبه السيرفر: تعليم الصف المحلي على إنه ملغي كان هيبقى
    // قيمة كاذبة، فالشاشة بتستنى المزامنة (نفس قاعدة القيود في المرحلة 2).
  },
  restoreCurrent: async (tx, current) => restoreTables(tx, current),
};

const forgiveDebt: OpSpec = {
  kind: 'forgive_customer_debt',
  tables: ['customer_ledger'],
  payload: (values) => {
    const customerId = text(values.customerId);
    const amount = num(values.amount);
    const reason = (text(values.reason) ?? '').trim();
    if (!customerId || amount === null) return null;
    if (!piastres(amount, 1, EDIT_TOTAL_MAX)) return null;
    if (reason.length < FORGIVE_REASON_MIN || reason.length > FORGIVE_REASON_MAX) return null;
    return {
      customer_id: customerId,
      amount,
      reason,
      device_code: text(values.deviceCode),
      depends_on: dependsOn(values.dependsOn),
    };
  },
  targets: async () => [],
  apply: async () => {
    // قيد المسامحة بيكتبه السيرفر بمعرّفه، وبينزل بالمزامنة.
  },
};

export const EDITS_SPECS: OpSpec[] = [
  editSale,
  voidSale,
  changeCustomer,
  voidCollection,
  forgiveDebt,
];
