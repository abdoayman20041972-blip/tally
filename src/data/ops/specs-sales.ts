/**
 * أنواع المرحلة 3 على البوابة (بند 2): البيع والتحصيل.
 *
 * المصدر الملزم `supabase/migrations/0048_phase3_validate.sql` (مفاتيح مغلقة)
 * و`0049_phase3_sale_precheck.sql` (فحوص الحالة). الملف ده مرآة الكلاينت:
 * الحمولة بنفس المفاتيح، والكتابة المتفائلة محليًا بنفس أثر السيرفر (0050)،
 * وشكل `current` اللي بيرجع مع `review` (لقطة الفاتورة).
 *
 * الكتابة المتفائلة بتزوّد `sales.rev` بواحد زي السيرفر بالحرف: `base_rev`
 * بيتبعت من الصف المحلي، فأي انحراف بين العدّادين كان بيرجّع sale_rev_conflict
 * على كل عملية بعد الأولى.
 *
 * `void_collection` مالهاش صف متفائل: معرّف القيد العكسي بيتولّد على السيرفر
 * (الحمولة مالهاش مفتاح id)، فالرصيد بيتحدّث بالمزامنة. الحالة بتتعرض
 * «مستنية الرفع» من `pending_ops` زي أي عملية.
 */
import type { OpSpec, OpTarget, OpTx } from './types';
import { num, text, updateRow } from './helpers';
import {
  dateOk,
  DEVICE_CODE,
  NOTE_MAX,
  piastres,
  PRICE_MAX,
  PRICE_MIN,
  RECEIPT_SHAPE,
  unitOk,
} from './limits';
import { lineTotal } from '../../domain/sale';

const KG_MIN = 1;
const KG_MAX = 100000;
const COUNT_MAX = 10000;
const MAX_LINES = 50;
const AMOUNT_MAX = 100000000;
const BASE_REV_MAX = 1000000;
const DIGEST_SHAPE = /^[0-9a-f]{64}$/;
const SALE_DEVICE_SHAPE = /^[A-Za-z0-9-]{1,20}$/;

function qtyOkForUnit(unit: string, qty: number): boolean {
  if (unit === 'kg') return qty >= KG_MIN && qty <= KG_MAX;
  return qty >= 1 && qty <= COUNT_MAX;
}

async function insertRow(
  tx: OpTx,
  table: string,
  columns: Record<string, unknown>,
): Promise<void> {
  const names = Object.keys(columns);
  const placeholders = names.map(() => '?').join(', ');
  const values = names.map((name) => {
    const value = columns[name];
    if (typeof value === 'boolean') return value ? 1 : 0;
    if (value === undefined) return null;
    return value as string | number | null;
  });
  await tx.execute(`INSERT OR REPLACE INTO ${table} (${names.join(', ')}) VALUES (${placeholders})`, [
    ...values,
  ]);
}

/** بيزوّد rev الفاتورة محليًا — نفس اللي السيرفر بيعمله في كل عملية ناجحة. */
async function bumpRev(tx: OpTx, saleId: string): Promise<void> {
  await tx.execute('UPDATE sales SET rev = rev + 1 WHERE id = ?', [saleId]);
}

function saleTarget(saleId: string): OpTarget {
  return { table: 'sales', id: saleId };
}

// ---------- فتح فاتورة ----------
const openSale: OpSpec = {
  kind: 'open_sale',
  tables: ['sales'],
  payload: (values) => {
    const saleId = text(values.sale_id);
    const receipt = text(values.receipt_no);
    const device = text(values.device_code);
    const openedDate = text(values.opened_date);
    const openedAt = text(values.opened_at);
    const daySeq = num(values.day_seq);
    if (!saleId || !receipt || !device || !openedDate || !openedAt || daySeq === null) return null;
    if (!RECEIPT_SHAPE.test(receipt)) return null;
    if (!SALE_DEVICE_SHAPE.test(device)) return null;
    if (!piastres(daySeq, 1, 9999)) return null;
    if (!dateOk(openedDate)) return null;
    const payload: Record<string, unknown> = {
      sale_id: saleId,
      receipt_no: receipt,
      day_seq: daySeq,
      opened_date: openedDate,
      opened_at: openedAt,
      device_code: device,
    };
    if ('customer_id' in values) {
      if (values.customer_id !== null && typeof values.customer_id !== 'string') return null;
      payload.customer_id = values.customer_id;
    }
    if ('note' in values) {
      if (values.note !== null && (typeof values.note !== 'string' || values.note.length > NOTE_MAX)) {
        return null;
      }
      payload.note = values.note;
    }
    return payload;
  },
  targets: async (_tx, values) => [saleTarget(text(values.sale_id) ?? '')],
  apply: async (tx, values) => {
    const saleId = text(values.sale_id) ?? '';
    const at = text(values.opened_at) ?? new Date().toISOString();
    await insertRow(tx, 'sales', {
      id: saleId,
      shop_id: text(values.shop_id),
      receipt_no: text(values.receipt_no),
      day_seq: num(values.day_seq),
      opened_date: text(values.opened_date),
      business_date: null,
      status: 'open',
      customer_id: (values.customer_id ?? null) as string | null,
      owner_device_code: text(values.device_code),
      opened_at: at,
      finalized_at: null,
      voided_at: null,
      voided_by: null,
      void_reason: null,
      total: 0,
      paid_cash: 0,
      on_credit: 0,
      over_limit: 0,
      rev: 0,
      note: (values.note ?? null) as string | null,
      taken_over_by: null,
      taken_over_at: null,
      created_at: at,
      created_by: text(values.user_id),
    });
  },
};

// ---------- إضافة سطر ----------
const addSaleLine: OpSpec = {
  kind: 'add_sale_line',
  tables: ['sales', 'sale_lines'],
  payload: (values) => {
    const saleId = text(values.sale_id);
    const lineId = text(values.line_id);
    const device = text(values.device_code);
    const productId = text(values.product_id);
    const unit = text(values.unit);
    const qty = num(values.qty);
    const price = num(values.price);
    const original = num(values.original_price);
    const baseRev = num(values.base_rev);
    if (!saleId || !lineId || !device || !productId || !unit) return null;
    if (!SALE_DEVICE_SHAPE.test(device)) return null;
    if (qty === null || price === null || original === null || baseRev === null) return null;
    if (!unitOk(unit) || !qtyOkForUnit(unit, qty)) return null;
    if (!piastres(price, PRICE_MIN, PRICE_MAX)) return null;
    if (!piastres(original, PRICE_MIN, PRICE_MAX)) return null;
    if (!piastres(baseRev, 0, BASE_REV_MAX)) return null;
    return {
      sale_id: saleId,
      line_id: lineId,
      device_code: device,
      base_rev: baseRev,
      product_id: productId,
      qty,
      unit,
      price,
      original_price: original,
    };
  },
  targets: async (_tx, values) => [
    { table: 'sale_lines', id: text(values.line_id) ?? '' },
    saleTarget(text(values.sale_id) ?? ''),
  ],
  apply: async (tx, values) => {
    const lineId = text(values.line_id) ?? '';
    const saleId = text(values.sale_id) ?? '';
    const unit = (text(values.unit) ?? 'piece') as 'kg' | 'piece' | 'head';
    const qty = num(values.qty) ?? 0;
    const price = num(values.price) ?? 0;
    const original = num(values.original_price) ?? price;
    const name = text(values.name_snapshot) ?? '';
    await insertRow(tx, 'sale_lines', {
      id: lineId,
      shop_id: text(values.shop_id),
      sale_id: saleId,
      product_id: text(values.product_id),
      name_snapshot: name,
      unit,
      qty,
      original_price_snapshot: original,
      price_snapshot: price,
      price_overridden: price !== original,
      price_drift_minor: price !== original && values.driftMinor === true,
      line_total: lineTotal(unit, qty, price),
      removed_at: null,
      removed_by: null,
      created_at: new Date().toISOString(),
      created_by: text(values.user_id),
    });
    await bumpRev(tx, saleId);
  },
};

// ---------- تعديل سطر ----------
const updateSaleLine: OpSpec = {
  kind: 'update_sale_line',
  tables: ['sales', 'sale_lines'],
  payload: (values) => {
    const saleId = text(values.sale_id);
    const lineId = text(values.line_id);
    const device = text(values.device_code);
    const baseRev = num(values.base_rev);
    if (!saleId || !lineId || !device || baseRev === null) return null;
    if (!SALE_DEVICE_SHAPE.test(device) || !piastres(baseRev, 0, BASE_REV_MAX)) return null;
    if (!('qty' in values) && !('price' in values) && !('removed' in values)) return null;
    const payload: Record<string, unknown> = {
      sale_id: saleId,
      line_id: lineId,
      device_code: device,
      base_rev: baseRev,
    };
    if ('qty' in values) {
      const qty = num(values.qty);
      if (qty === null || qty < 1) return null;
      payload.qty = qty;
    }
    if ('price' in values) {
      if (!piastres(values.price, PRICE_MIN, PRICE_MAX)) return null;
      payload.price = values.price;
    }
    if ('removed' in values) {
      if (typeof values.removed !== 'boolean') return null;
      payload.removed = values.removed;
    }
    return payload;
  },
  targets: async (_tx, values) => [
    { table: 'sale_lines', id: text(values.line_id) ?? '' },
    saleTarget(text(values.sale_id) ?? ''),
  ],
  apply: async (tx, values) => {
    const lineId = text(values.line_id) ?? '';
    const saleId = text(values.sale_id) ?? '';
    const row = await tx.getOptional<{
      unit: string;
      qty: number;
      price_snapshot: number;
    }>('SELECT unit, qty, price_snapshot FROM sale_lines WHERE id = ?', [lineId]);
    const unit = (row?.unit ?? 'piece') as 'kg' | 'piece' | 'head';
    const qty = 'qty' in values ? (num(values.qty) ?? 0) : (row?.qty ?? 0);
    const price = 'price' in values ? (num(values.price) ?? 0) : (row?.price_snapshot ?? 0);
    const removed = values.removed === true;
    await updateRow(tx, 'sale_lines', lineId, {
      qty,
      price_snapshot: price,
      line_total: lineTotal(unit, qty, price),
      removed_at: removed ? new Date().toISOString() : null,
      removed_by: removed ? text(values.user_id) : null,
    });
    await bumpRev(tx, saleId);
  },
  touched: (values) => {
    const columns = ['qty', 'price_snapshot', 'line_total', 'removed_at', 'removed_by'];
    if (!('qty' in values)) return columns.filter((name) => name !== 'qty');
    return columns;
  },
};

// ---------- عميل الفاتورة ----------
const setSaleCustomer: OpSpec = {
  kind: 'set_sale_customer',
  tables: ['sales'],
  payload: (values) => {
    const saleId = text(values.sale_id);
    const device = text(values.device_code);
    const baseRev = num(values.base_rev);
    if (!saleId || !device || baseRev === null) return null;
    if (!SALE_DEVICE_SHAPE.test(device) || !piastres(baseRev, 0, BASE_REV_MAX)) return null;
    if (!('customer_id' in values)) return null;
    if (values.customer_id !== null && typeof values.customer_id !== 'string') return null;
    return { sale_id: saleId, device_code: device, base_rev: baseRev, customer_id: values.customer_id };
  },
  targets: async (_tx, values) => [saleTarget(text(values.sale_id) ?? '')],
  apply: async (tx, values) => {
    const saleId = text(values.sale_id) ?? '';
    await updateRow(tx, 'sales', saleId, { customer_id: (values.customer_id ?? null) as string | null });
    await bumpRev(tx, saleId);
  },
  touched: () => ['customer_id'],
};

// ---------- ملاحظة الفاتورة ----------
const setSaleNote: OpSpec = {
  kind: 'set_sale_note',
  tables: ['sales'],
  payload: (values) => {
    const saleId = text(values.sale_id);
    const device = text(values.device_code);
    const baseRev = num(values.base_rev);
    if (!saleId || !device || baseRev === null) return null;
    if (!SALE_DEVICE_SHAPE.test(device) || !piastres(baseRev, 0, BASE_REV_MAX)) return null;
    if (!('note' in values)) return null;
    if (values.note !== null && (typeof values.note !== 'string' || values.note.length > NOTE_MAX)) {
      return null;
    }
    return { sale_id: saleId, device_code: device, base_rev: baseRev, note: values.note };
  },
  targets: async (_tx, values) => [saleTarget(text(values.sale_id) ?? '')],
  apply: async (tx, values) => {
    const saleId = text(values.sale_id) ?? '';
    await updateRow(tx, 'sales', saleId, { note: (values.note ?? null) as string | null });
    await bumpRev(tx, saleId);
  },
  touched: () => ['note'],
};

// ---------- استلام فاتورة ----------
const takeOverOpenSale: OpSpec = {
  kind: 'take_over_open_sale',
  tables: ['sales'],
  payload: (values) => {
    const saleId = text(values.sale_id);
    const device = text(values.device_code);
    const baseRev = num(values.base_rev);
    if (!saleId || !device || baseRev === null) return null;
    if (!SALE_DEVICE_SHAPE.test(device) || !piastres(baseRev, 0, BASE_REV_MAX)) return null;
    return { sale_id: saleId, device_code: device, base_rev: baseRev };
  },
  targets: async (_tx, values) => [saleTarget(text(values.sale_id) ?? '')],
  apply: async (tx, values) => {
    const saleId = text(values.sale_id) ?? '';
    await updateRow(tx, 'sales', saleId, {
      owner_device_code: text(values.device_code),
      taken_over_by: text(values.user_id),
      taken_over_at: new Date().toISOString(),
    });
    await bumpRev(tx, saleId);
  },
  touched: () => ['owner_device_code', 'taken_over_by', 'taken_over_at'],
};

// ---------- إلغاء فاتورة مفتوحة ----------
const voidOpenSale: OpSpec = {
  kind: 'void_open_sale',
  tables: ['sales'],
  payload: (values) => {
    const saleId = text(values.sale_id);
    const device = text(values.device_code);
    const baseRev = num(values.base_rev);
    const reason = text(values.reason);
    if (!saleId || !device || baseRev === null || !reason) return null;
    if (!SALE_DEVICE_SHAPE.test(device) || !piastres(baseRev, 0, BASE_REV_MAX)) return null;
    if (reason !== 'mistake' && reason !== 'abandoned') return null;
    return { sale_id: saleId, device_code: device, base_rev: baseRev, reason };
  },
  targets: async (_tx, values) => [saleTarget(text(values.sale_id) ?? '')],
  apply: async (tx, values) => {
    const saleId = text(values.sale_id) ?? '';
    await updateRow(tx, 'sales', saleId, {
      status: 'void',
      voided_at: new Date().toISOString(),
      voided_by: text(values.user_id),
      void_reason: text(values.reason),
    });
    await bumpRev(tx, saleId);
  },
  touched: () => ['status', 'voided_at', 'voided_by', 'void_reason'],
};

// ---------- الإتمام ----------
const finalizeSale: OpSpec = {
  kind: 'finalize_sale',
  tables: ['sales', 'sale_payments', 'customer_ledger'],
  payload: (values) => {
    const saleId = text(values.sale_id);
    const device = text(values.device_code);
    const baseRev = num(values.base_rev);
    const total = num(values.total);
    const paid = num(values.paid_cash);
    const credit = num(values.on_credit);
    const count = num(values.lines_count);
    const digest = text(values.lines_digest);
    const businessDate = text(values.business_date);
    const finalizedAt = text(values.finalized_at);
    if (!saleId || !device || !businessDate || !finalizedAt || !digest) return null;
    if (baseRev === null || total === null || paid === null || credit === null || count === null) {
      return null;
    }
    if (!SALE_DEVICE_SHAPE.test(device) || !piastres(baseRev, 0, BASE_REV_MAX)) return null;
    if (!piastres(total, 0, AMOUNT_MAX) || !piastres(paid, 0, AMOUNT_MAX)) return null;
    if (!piastres(credit, 0, AMOUNT_MAX)) return null;
    if (!dateOk(businessDate) || !DIGEST_SHAPE.test(digest)) return null;
    if (count < 1 || count > MAX_LINES) return null;
    if (paid + credit !== total) return null;
    const payload: Record<string, unknown> = {
      sale_id: saleId,
      device_code: device,
      base_rev: baseRev,
      total,
      lines_count: count,
      lines_digest: digest,
      paid_cash: paid,
      on_credit: credit,
      business_date: businessDate,
      finalized_at: finalizedAt,
    };
    if (paid > 0) {
      const paymentId = text(values.payment_id);
      if (!paymentId) return null;
      payload.payment_id = paymentId;
    }
    if (credit > 0) {
      const ledgerId = text(values.ledger_entry_id);
      const customerId = text(values.customer_id);
      if (!ledgerId || !customerId) return null;
      payload.ledger_entry_id = ledgerId;
      payload.customer_id = customerId;
    } else if ('customer_id' in values && values.customer_id !== null) {
      payload.customer_id = values.customer_id;
    }
    return payload;
  },
  targets: async (_tx, values) => {
    const rows: OpTarget[] = [saleTarget(text(values.sale_id) ?? '')];
    if (num(values.paid_cash) !== null && (num(values.paid_cash) ?? 0) > 0) {
      rows.push({ table: 'sale_payments', id: text(values.payment_id) ?? '' });
    }
    if ((num(values.on_credit) ?? 0) > 0) {
      rows.push({ table: 'customer_ledger', id: text(values.ledger_entry_id) ?? '' });
    }
    return rows;
  },
  apply: async (tx, values) => {
    const saleId = text(values.sale_id) ?? '';
    const total = num(values.total) ?? 0;
    const paid = num(values.paid_cash) ?? 0;
    const credit = num(values.on_credit) ?? 0;
    const businessDate = text(values.business_date) ?? '';
    const finalizedAt = text(values.finalized_at) ?? new Date().toISOString();
    const customerId = (values.customer_id ?? null) as string | null;
    await updateRow(tx, 'sales', saleId, {
      total,
      paid_cash: paid,
      on_credit: credit,
      business_date: businessDate,
      finalized_at: finalizedAt,
      status: 'final',
      customer_id: customerId,
      over_limit: values.overLimit === true ? 1 : 0,
    });
    await bumpRev(tx, saleId);
    if (paid > 0) {
      await insertRow(tx, 'sale_payments', {
        id: text(values.payment_id),
        shop_id: text(values.shop_id),
        sale_id: saleId,
        amount: paid,
        kind: 'sale_cash',
        business_date: businessDate,
        at: finalizedAt,
        by: text(values.user_id),
        created_at: finalizedAt,
        created_by: text(values.user_id),
      });
    }
    if (credit > 0) {
      await insertRow(tx, 'customer_ledger', {
        id: text(values.ledger_entry_id),
        shop_id: text(values.shop_id),
        customer_id: customerId,
        amount: credit,
        reason: 'sale_credit',
        ref_id: saleId,
        reversed_ref_id: null,
        business_date: businessDate,
        at: finalizedAt,
        note: null,
        created_at: finalizedAt,
        created_by: text(values.user_id),
      });
    }
  },
  touched: () => ['total', 'paid_cash', 'on_credit', 'business_date', 'finalized_at', 'status', 'customer_id', 'over_limit'],
};

// ---------- تحصيل دين ----------
const collectDebt: OpSpec = {
  kind: 'collect_debt',
  tables: ['customer_ledger'],
  payload: (values) => {
    const collectionId = text(values.collection_id);
    const customerId = text(values.customer_id);
    const amount = num(values.amount);
    const businessDate = text(values.business_date);
    if (!collectionId || !customerId || !businessDate) return null;
    if (amount === null || !piastres(amount, 1, AMOUNT_MAX)) return null;
    if (!dateOk(businessDate)) return null;
    const payload: Record<string, unknown> = {
      collection_id: collectionId,
      customer_id: customerId,
      amount,
      business_date: businessDate,
    };
    if ('note' in values) {
      if (values.note !== null && (typeof values.note !== 'string' || values.note.length > NOTE_MAX)) {
        return null;
      }
      payload.note = values.note;
    }
    return payload;
  },
  targets: async (_tx, values) => [
    { table: 'customer_ledger', id: text(values.collection_id) ?? '' },
  ],
  apply: async (tx, values) => {
    const id = text(values.collection_id) ?? '';
    const at = new Date().toISOString();
    await insertRow(tx, 'customer_ledger', {
      id,
      shop_id: text(values.shop_id),
      customer_id: text(values.customer_id),
      amount: -(num(values.amount) ?? 0),
      reason: 'collection',
      ref_id: id,
      reversed_ref_id: null,
      business_date: text(values.business_date),
      at,
      note: (values.note ?? null) as string | null,
      created_at: at,
      created_by: text(values.user_id),
    });
  },
};

// ---------- تصحيح الرصيد الافتتاحي ----------
const adjustBalance: OpSpec = {
  kind: 'adjust_customer_balance',
  tables: ['customer_ledger'],
  payload: (values) => {
    const adjustmentId = text(values.adjustment_id);
    const customerId = text(values.customer_id);
    const amount = num(values.amount);
    const reason = text(values.reason);
    const businessDate = text(values.business_date);
    if (!adjustmentId || !customerId || !reason || !businessDate) return null;
    if (amount === null || !Number.isInteger(amount) || amount === 0) return null;
    if (Math.abs(amount) > AMOUNT_MAX) return null;
    const trimmed = reason.trim();
    if (trimmed.length < 3 || trimmed.length > 200) return null;
    if (!dateOk(businessDate)) return null;
    return {
      adjustment_id: adjustmentId,
      customer_id: customerId,
      amount,
      reason: trimmed,
      business_date: businessDate,
    };
  },
  targets: async (_tx, values) => [
    { table: 'customer_ledger', id: text(values.adjustment_id) ?? '' },
  ],
  apply: async (tx, values) => {
    const id = text(values.adjustment_id) ?? '';
    const at = new Date().toISOString();
    await insertRow(tx, 'customer_ledger', {
      id,
      shop_id: text(values.shop_id),
      customer_id: text(values.customer_id),
      amount: num(values.amount) ?? 0,
      reason: 'adjust',
      ref_id: id,
      reversed_ref_id: null,
      business_date: text(values.business_date),
      at,
      note: text(values.reason),
      created_at: at,
      created_by: text(values.user_id),
    });
  },
};

// ---------- إلغاء تحصيل ----------
const voidCollection: OpSpec = {
  kind: 'void_collection',
  tables: ['customer_ledger'],
  payload: (values) => {
    const entryId = text(values.collection_entry_id);
    const reason = text(values.reason);
    const businessDate = text(values.business_date);
    const device = text(values.device_code);
    if (!entryId || !reason || !businessDate || !device) return null;
    const trimmed = reason.trim();
    if (trimmed.length < 3 || trimmed.length > 200) return null;
    if (!dateOk(businessDate) || !SALE_DEVICE_SHAPE.test(device)) return null;
    return {
      collection_entry_id: entryId,
      reason: trimmed,
      business_date: businessDate,
      device_code: device,
    };
  },
  // مفيش صف متفائل: معرّف القيد العكسي على السيرفر.
  targets: async () => [],
  apply: async () => undefined,
};

/** شكل `current` الراجع مع review للفواتير: بيتطبق على أعمدة الفاتورة بس. */
async function restoreSale(tx: OpTx, current: Record<string, unknown>, targets: OpTarget[]): Promise<void> {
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
  // المصالحة على الصفوف التانية (دفعة/قيد) بتتم من `before_json` في reconcile:
  // الصفوف اللي العملية أنشأتها بتتشال، واللي كانت موجودة بترجع للقطتها.
  void targets;
}

export const SALES_SPECS: OpSpec[] = [
  openSale,
  addSaleLine,
  updateSaleLine,
  setSaleCustomer,
  setSaleNote,
  takeOverOpenSale,
  voidOpenSale,
  finalizeSale,
  collectDebt,
  adjustBalance,
  voidCollection,
].map((spec) => ({ ...spec, restoreCurrent: spec.restoreCurrent ?? restoreSale }));
