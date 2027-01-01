/** أنواع أسطر الفاتورة وفتحها وعميلها وملاحظتها والاستلام والإلغاء. */
import type { OpSpec } from './types';
import { num, text, updateRow } from './helpers';
import {
  NAME_MAX,
  NOTE_MAX,
  piastres,
  PRICE_MAX,
  PRICE_MIN,
  RECEIPT_SHAPE,
  dateOk,
  unitOk,
} from './limits';
import { lineTotal } from '../../domain/sale';
import {
  BASE_REV_MAX,
  bumpRev,
  insertRow,
  qtyOkForUnit,
  SALE_DEVICE_SHAPE,
  saleTarget,
} from './specs-sales-shared';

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
      if (
        values.note !== null &&
        (typeof values.note !== 'string' || values.note.length > NOTE_MAX)
      ) {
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

const addSaleLine: OpSpec = {
  kind: 'add_sale_line',
  tables: ['sales', 'sale_lines'],
  payload: (values) => {
    const saleId = text(values.sale_id);
    const lineId = text(values.line_id);
    const device = text(values.device_code);
    const productId = text(values.product_id);
    // السطر الحرّ (0094): اسم بدل `product_id`، واحد بالظبط من الاتنين.
    const freeName = (text(values.free_name) ?? '').trim();
    const unit = text(values.unit);
    const qty = num(values.qty);
    const price = num(values.price);
    const original = num(values.original_price);
    const baseRev = num(values.base_rev);
    if (!saleId || !lineId || !device || !unit) return null;
    if (Boolean(productId) === Boolean(freeName)) return null;
    if (freeName.length > NAME_MAX) return null;
    if (!SALE_DEVICE_SHAPE.test(device)) return null;
    if (qty === null || price === null || original === null || baseRev === null) return null;
    if (!unitOk(unit) || !qtyOkForUnit(unit, qty)) return null;
    if (!piastres(price, PRICE_MIN, PRICE_MAX)) return null;
    if (!piastres(original, PRICE_MIN, PRICE_MAX)) return null;
    if (!piastres(baseRev, 0, BASE_REV_MAX)) return null;
    // الحرّ مالوش سعر مرجعي على السيرفر: السعر الأصلي لازم يساوي السعر.
    if (freeName && original !== price) return null;
    const payload: Record<string, unknown> = {
      sale_id: saleId,
      line_id: lineId,
      device_code: device,
      base_rev: baseRev,
      qty,
      unit,
      price,
      original_price: original,
    };
    if (productId) payload.product_id = productId;
    else payload.name = freeName;
    return payload;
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
      product_id: text(values.product_id) ?? null,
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
      original_price_snapshot: number | null;
    }>('SELECT unit, qty, price_snapshot, original_price_snapshot FROM sale_lines WHERE id = ?', [
      lineId,
    ]);
    const unit = (row?.unit ?? 'piece') as 'kg' | 'piece' | 'head';
    const qty = 'qty' in values ? (num(values.qty) ?? 0) : (row?.qty ?? 0);
    const price = 'price' in values ? (num(values.price) ?? 0) : (row?.price_snapshot ?? 0);
    const patch: Record<string, unknown> = {
      qty,
      price_snapshot: price,
      line_total: lineTotal(unit, qty, price),
    };
    // السعر اتغيّر؟ علم «السعر متعدّل» لازم يتحرك معاه، وإلا السطر بيفضل عليه
    // علم قديم ولو رجع السعر لسعره الأصلي (مراجعة جيمناي هليوم، عالي-4).
    if ('price' in values) {
      patch.price_overridden = price !== (row?.original_price_snapshot ?? price) ? 1 : 0;
    }
    // `removed` غايب = «متلمسش الشيل»: تعديل كمية على سطر مشال ما يرجّعوش
    // للحياة بصمت (عالي-4).
    if ('removed' in values) {
      const removed = values.removed === true;
      patch.removed_at = removed ? new Date().toISOString() : null;
      patch.removed_by = removed ? text(values.user_id) : null;
    }
    await updateRow(tx, 'sale_lines', lineId, patch);
    await bumpRev(tx, saleId);
  },
  touched: (values) => {
    // `rev` معاهم: الفاتورة بتتزوّد rev على السيرفر، فبدون إرجاعه هنا العملية
    // الجاية بتتقارن بـrev قديم وتفضل تدخل مراجعة sale_rev_conflict.
    const columns = ['qty', 'price_snapshot', 'line_total', 'rev'];
    if ('price' in values) columns.push('price_overridden');
    if ('removed' in values) columns.push('removed_at', 'removed_by');
    if (!('qty' in values)) return columns.filter((name) => name !== 'qty');
    return columns;
  },
};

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
    return {
      sale_id: saleId,
      device_code: device,
      base_rev: baseRev,
      customer_id: values.customer_id,
    };
  },
  targets: async (_tx, values) => [saleTarget(text(values.sale_id) ?? '')],
  apply: async (tx, values) => {
    const saleId = text(values.sale_id) ?? '';
    await updateRow(tx, 'sales', saleId, {
      customer_id: (values.customer_id ?? null) as string | null,
    });
    await bumpRev(tx, saleId);
  },
  touched: () => ['customer_id', 'rev'],
};

export const SALE_LINE_SPECS: OpSpec[] = [openSale, addSaleLine, updateSaleLine, setSaleCustomer];
