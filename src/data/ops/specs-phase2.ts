/**
 * أنواع المرحلة 2 على البوابة: الأصناف والأسعار والعملاء.
 * المفاتيح والحدود من عقد 0031 — الأرقام في `limits.ts`، والتحقق هنا بيطابق
 * `validate_operation` بالحرف. الأنواع اللي السيرفر بيولّد لها `id` بنفسه
 * (إنشاء صنف/عميل، ترتيب، رصيد افتتاحي) مالها صفوف محلية.
 */
import type { OpSpec } from './types';
import { bool, idsOf, num, text, updateRow } from './helpers';
import {
  BASE_PRICE_MIN,
  BATCH_MAX,
  BATCH_MIN,
  CREDIT_LIMIT_MAX,
  nameOk,
  noteOk,
  phoneOk,
  piastres,
  PRICE_MAX,
  PRICE_MIN,
  SORT_MAX,
  SORT_MIN,
  unitOk,
} from './limits';

/** دفعة أسعار: عملية واحدة، RPC واحد، والدفعة كلها بتنجح أو ترجع كلها. */
const setPrices: OpSpec = {
  kind: 'set_prices',
  tables: ['products'],
  payload: (values) => {
    const items = Array.isArray(values.items) ? values.items : null;
    if (!items || items.length < BATCH_MIN || items.length > BATCH_MAX) return null;
    const shaped: { product_id: string; price: number; base_price: number }[] = [];
    for (const item of items) {
      const row = (item ?? {}) as Record<string, unknown>;
      const productId = text(row.product_id);
      const price = num(row.price);
      const base = num(row.base_price);
      // base_price إلزامي على السيرفر (0 = صنف لسه من غير سعر)، مش null.
      if (!productId || price === null || base === null) return null;
      if (!piastres(price, PRICE_MIN, PRICE_MAX)) return null;
      if (!piastres(base, BASE_PRICE_MIN, PRICE_MAX)) return null;
      shaped.push({ product_id: productId, price, base_price: base });
    }
    return { items: shaped };
  },
  targets: async (_tx, values) =>
    (values.items as { product_id: string }[]).map((item) => ({
      table: 'products',
      id: item.product_id,
    })),
  apply: async (tx, values, targets) => {
    const prices = new Map(
      (values.items as { product_id: string; price: number }[]).map((item) => [
        item.product_id,
        item.price,
      ]),
    );
    for (const target of idsOf(targets, 'products')) {
      const price = prices.get(target);
      if (price === undefined) continue;
      await updateRow(tx, 'products', target, { price });
    }
  },
  touched: () => ['price'],
  restoreCurrent: async (tx, current, targets) => {
    const items = Array.isArray(current.items) ? (current.items as Record<string, unknown>[]) : [];
    const prices = new Map(items.map((item) => [text(item.product_id), num(item.price)]));
    for (const target of idsOf(targets, 'products')) {
      const price = prices.get(target);
      if (price === null || price === undefined) continue;
      await updateRow(tx, 'products', target, { price });
    }
  },
};

const setCreditLimit: OpSpec = {
  kind: 'set_credit_limit',
  tables: ['customers'],
  payload: (values) => {
    const customerId = text(values.customer_id);
    if (!customerId) return null;
    // المفتاحين إلزاميين صراحةً: غياب أي واحد = bad_payload على السيرفر.
    if (!('credit_limit' in values) || !('base_credit_limit' in values)) return null;
    const limit = values.credit_limit;
    const base = values.base_credit_limit;
    // null = «شيل الحد»، و0 = «تنبيه من أول جنيه» — الاتنين مسموحين.
    const okLimit = limit === null || piastres(limit, 0, CREDIT_LIMIT_MAX);
    const okBase = base === null || piastres(base, 0, CREDIT_LIMIT_MAX);
    if (!okLimit || !okBase) return null;
    return { customer_id: customerId, credit_limit: limit, base_credit_limit: base };
  },
  targets: async (_tx, values) => [{ table: 'customers', id: String(values.customer_id) }],
  apply: async (tx, values, targets) => {
    for (const target of targets) {
      await updateRow(tx, target.table, target.id, {
        credit_limit: values.credit_limit === null ? null : Number(values.credit_limit),
      });
    }
  },
  touched: () => ['credit_limit'],
  restoreCurrent: async (tx, current, targets) => {
    const limit = 'credit_limit' in current ? current.credit_limit : undefined;
    if (limit === undefined) return;
    for (const target of targets) {
      await updateRow(tx, target.table, target.id, {
        credit_limit: limit === null ? null : Number(limit),
      });
    }
  },
};

/** تعديل صنف: أي مجموعة من (اسم/وحدة/ترتيب)، والوحدة بتتقفل على السيرفر لو اتباع. */
const updateProduct: OpSpec = {
  kind: 'update_product',
  tables: ['products'],
  touched: (values) => ['name', 'unit', 'sort'].filter((key) => key in values),
  payload: (values) => {
    const productId = text(values.product_id);
    if (!productId) return null;
    const payload: Record<string, unknown> = { product_id: productId };
    if ('name' in values) {
      if (!nameOk(values.name)) return null;
      payload.name = values.name;
    }
    if ('unit' in values) {
      if (!unitOk(values.unit)) return null;
      payload.unit = values.unit;
    }
    if ('sort' in values) {
      if (!piastres(values.sort, SORT_MIN, SORT_MAX)) return null;
      payload.sort = values.sort;
    }
    if (Object.keys(payload).length === 1) return null;
    return payload;
  },
  targets: async (_tx, values) => [{ table: 'products', id: String(values.product_id) }],
  apply: async (tx, values, targets) => {
    const columns: Record<string, unknown> = {};
    for (const key of ['name', 'unit', 'sort']) {
      if (key in values) columns[key] = values[key];
    }
    for (const target of targets) await updateRow(tx, target.table, target.id, columns);
  },
};

const setProductActive: OpSpec = {
  kind: 'set_product_active',
  tables: ['products'],
  touched: () => ['active'],
  payload: (values) => {
    const productId = text(values.product_id);
    const active = bool(values.active);
    if (!productId || active === null) return null;
    return { product_id: productId, active };
  },
  targets: async (_tx, values) => [{ table: 'products', id: String(values.product_id) }],
  apply: async (tx, values, targets) => {
    for (const target of targets) {
      await updateRow(tx, target.table, target.id, { active: values.active === true ? 1 : 0 });
    }
  },
};

/** تعديل عميل: الغايب = سيبه، و`null` الصريح = امسح القيمة (بند 1). */
const updateCustomer: OpSpec = {
  kind: 'update_customer',
  tables: ['customers'],
  touched: (values) => ['name', 'phone', 'note'].filter((key) => key in values),
  payload: (values) => {
    const customerId = text(values.customer_id);
    if (!customerId) return null;
    // `credit_limit` مش بييجي من هنا خالص: ليه نوع لوحده (`set_credit_limit`)،
    // والسيرفر بيرفضه بـ`credit_limit_not_allowed`.
    if ('credit_limit' in values) return null;
    const payload: Record<string, unknown> = { customer_id: customerId };
    if ('name' in values) {
      if (!nameOk(values.name)) return null;
      payload.name = values.name;
    }
    if ('phone' in values) {
      if (!phoneOk(values.phone)) return null;
      payload.phone = values.phone;
    }
    if ('note' in values) {
      if (!noteOk(values.note)) return null;
      payload.note = values.note;
    }
    if (Object.keys(payload).length === 1) return null;
    return payload;
  },
  targets: async (_tx, values) => [{ table: 'customers', id: String(values.customer_id) }],
  apply: async (tx, values, targets) => {
    const columns: Record<string, unknown> = {};
    for (const key of ['name', 'phone', 'note']) {
      if (key in values) columns[key] = values[key];
    }
    for (const target of targets) await updateRow(tx, target.table, target.id, columns);
  },
};

const setCustomerActive: OpSpec = {
  kind: 'set_customer_active',
  tables: ['customers'],
  touched: () => ['active'],
  payload: (values) => {
    const customerId = text(values.customer_id);
    const active = bool(values.active);
    if (!customerId || active === null) return null;
    return { customer_id: customerId, active };
  },
  targets: async (_tx, values) => [{ table: 'customers', id: String(values.customer_id) }],
  apply: async (tx, values, targets) => {
    for (const target of targets) {
      await updateRow(tx, target.table, target.id, { active: values.active === true ? 1 : 0 });
    }
  },
};

export const PHASE2_SPECS: OpSpec[] = [
  setPrices,
  setCreditLimit,
  updateProduct,
  setProductActive,
  updateCustomer,
  setCustomerActive,
];
