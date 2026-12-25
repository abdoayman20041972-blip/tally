/**
 * أنواع المرحلة 4 على البوابة (بند 1 و2): تعديل فاتورة، إلغاء فاتورة، إلغاء
 * تحصيل، تغيير عميل، مسامحة دين.
 *
 * العقد الملزم في `supabase/migrations/0067_phase4_edit_contract.sql`، والمفاتيح
 * هنا هي نفس مفاتيحه بالحرف. `tests/unit/op-contract-parity.test.ts` بيقارن
 * الاتنين، فأي انحراف بيرجع أحمر على CI.
 *
 * الكتابة المحلية: sales + sale_lines + pending_ops في معاملة واحدة (البوابة
 * بتفتحها). صفوف `sale_payments` و`customer_ledger` بيكتبها السيرفر بمعرّفاتها،
 * وبتنزل بالمزامنة — نفس قاعدة `record_opening_balance` في المرحلة 2: لو
 * كتبناها محليًا بمعرّف محلي، وصل صف السيرفر تاني وبقى عندنا قيدين لنفس الحركة.
 */
import type { OpSpec, OpTx } from './types';
import { num, text, updateRow, upsertRow } from './helpers';
import {
  DEPENDS_ON_MAX,
  EDIT_LINES_MAX,
  EDIT_LINES_MIN,
  EDIT_QTY_MAX,
  EDIT_TOTAL_MAX,
  FORGIVE_REASON_MAX,
  FORGIVE_REASON_MIN,
  piastres,
  PRICE_MAX,
  PRICE_MIN,
} from './limits';
import { lineTotal, type Unit } from '../../domain/edit';

interface LineInput {
  lineId: string;
  productId: string | null;
  qty: number;
  unit: Unit;
  price: number;
  originalPrice: number;
  removed: boolean;
}

const UNITS = new Set(['kg', 'piece', 'head']);

function readLines(raw: unknown): LineInput[] | null {
  if (!Array.isArray(raw)) return null;
  if (raw.length < EDIT_LINES_MIN || raw.length > EDIT_LINES_MAX) return null;
  const seen = new Set<string>();
  const lines: LineInput[] = [];
  for (const item of raw) {
    const row = (item ?? {}) as Record<string, unknown>;
    const lineId = text(row.lineId);
    const unit = text(row.unit);
    const qty = num(row.qty);
    const price = num(row.price);
    const original = num(row.originalPrice);
    const removed = row.removed;
    if (!lineId || seen.has(lineId)) return null;
    if (!unit || !UNITS.has(unit)) return null;
    if (qty === null || !piastres(qty, 0, EDIT_QTY_MAX)) return null;
    if (price === null || !piastres(price, PRICE_MIN, PRICE_MAX)) return null;
    if (original === null || !piastres(original, 0, PRICE_MAX)) return null;
    if (typeof removed !== 'boolean') return null;
    if (!removed && qty < 1) return null;
    seen.add(lineId);
    lines.push({
      lineId,
      productId: text(row.productId),
      qty,
      unit: unit as Unit,
      price,
      originalPrice: original,
      removed,
    });
  }
  return lines;
}

function readSnapshot(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object') return null;
  const snapshot = raw as Record<string, unknown>;
  const rev = num(snapshot.rev);
  const total = num(snapshot.total);
  const paid = num(snapshot.paid_cash);
  const credit = num(snapshot.on_credit);
  const digest = text(snapshot.lines_digest);
  if (rev === null || total === null || paid === null || credit === null || !digest) return null;
  return snapshot;
}

function dependsOn(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((value): value is string => typeof value === 'string').slice(0, DEPENDS_ON_MAX);
}

function settleOf(raw: unknown): 'credit' | 'refund' {
  return raw === 'refund' ? 'refund' : 'credit';
}

/** مصالحة متعددة الكيانات (بند 2): `current.tables` بترجّع صفوف الفاتورة. */
export async function restoreTables(tx: OpTx, current: Record<string, unknown>): Promise<void> {
  const tables = (current.tables ?? {}) as Record<string, unknown>;
  for (const [table, rows] of Object.entries(tables)) {
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      if (row && typeof row === 'object') {
        await upsertRow(tx, table, row as Record<string, unknown>);
      }
    }
  }
}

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
    for (const line of lines) {
      const total0 = lineTotal(line.unit, line.qty, line.price);
      if (existing.has(line.lineId)) {
        await updateRow(tx, 'sale_lines', line.lineId, {
          qty: line.qty,
          unit: line.unit,
          price_snapshot: line.price,
          line_total: total0,
          removed_at: line.removed ? new Date().toISOString() : null,
        });
      } else {
        await tx.execute(
          `INSERT OR REPLACE INTO sale_lines
             (id, sale_id, product_id, unit, qty, original_price_snapshot, price_snapshot,
              line_total, removed_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            line.lineId,
            saleId,
            line.productId,
            line.unit,
            line.qty,
            line.originalPrice,
            line.price,
            total0,
            line.removed ? new Date().toISOString() : null,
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
  touched: () => ['total', 'paid_cash', 'on_credit', 'customer_id'],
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
