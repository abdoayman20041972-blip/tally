/**
 * أنواع المرحلة 2 اللي حمولتها بس (المرحلة 2، بند 1).
 *
 * السيرفر بيولّد `id` بنفسه (`gen_random_uuid`)، فمفيش صف محلي يتكتب قبل
 * المزامنة — الشاشة بتعرض كارت «مستني الرفع» من `pending_ops` لحد ما الصف ينزل.
 * المفاتيح والحدود من عقد 0031، زي `specs-phase2.ts`.
 */
import type { OpSpec } from './types';
import { num, text } from './helpers';
import { insertRow } from './specs-sales-shared';
import {
  BATCH_MAX,
  BATCH_MIN,
  dateOk,
  nameOk,
  noteOk,
  OPENING_BALANCE_MAX,
  phoneOk,
  piastres,
  PRICE_MAX,
  PRICE_MIN,
  signedPiastres,
  SORT_MAX,
  SORT_MIN,
  unitOk,
} from './limits';

const createProduct: OpSpec = {
  kind: 'create_product',
  tables: [],
  payload: (values) => {
    if (!nameOk(values.name) || !unitOk(values.unit)) return null;
    const payload: Record<string, unknown> = { name: values.name, unit: values.unit };
    if ('price' in values) {
      if (!piastres(values.price, PRICE_MIN, PRICE_MAX)) return null;
      payload.price = values.price;
    }
    if ('sort' in values) {
      if (!piastres(values.sort, SORT_MIN, SORT_MAX)) return null;
      payload.sort = values.sort;
    }
    return payload;
  },
  targets: async () => [],
  apply: async () => undefined,
};

const createCustomer: OpSpec = {
  kind: 'create_customer',
  tables: ['customers'],
  payload: (values) => {
    if (!nameOk(values.name)) return null;
    if ('credit_limit' in values) return null;
    const payload: Record<string, unknown> = { name: values.name };
    if ('phone' in values) {
      if (!phoneOk(values.phone)) return null;
      payload.phone = values.phone;
    }
    if ('note' in values) {
      if (!noteOk(values.note)) return null;
      payload.note = values.note;
    }
    return payload;
  },
  // العميل الجديد بياخد معرّفه من `op_id`: السيرفر بيدرجه بنفس المعرّف
  // (`execute_operation` بقى بيستخدم `p_op_id`)، فالصف المتفائل اللي بنكتبه هنا
  // هو نفسه اللي بينزل من المزامنة، والفاتورة الآجلة تقدر تشاور عليه أوفلاين.
  targets: async (_tx, _values, opId) => [{ table: 'customers', id: opId ?? '' }],
  apply: async (tx, values, targets) => {
    for (const target of targets) {
      await insertRow(tx, 'customers', {
        id: target.id,
        shop_id: text(values.shop_id),
        name: text(values.name),
        phone: text(values.phone),
        note: text(values.note),
        credit_limit: null,
        active: 1,
        created_at: new Date().toISOString(),
        created_by: text(values.user_id),
      });
    }
  },
  dropCreated: true,
  touched: () => ['name', 'phone', 'note', 'credit_limit', 'active'],
};

/** ترتيب الأصناف: عناصر الدفعة مفتاحين بس (`product_id` و`sort`) — زي السيرفر. */
const reorderProducts: OpSpec = {
  kind: 'reorder_products',
  tables: [],
  payload: (values) => {
    const items = Array.isArray(values.items) ? values.items : null;
    if (!items || items.length < BATCH_MIN || items.length > BATCH_MAX) return null;
    const shaped: { product_id: string; sort: number }[] = [];
    for (const item of items) {
      const row = (item ?? {}) as Record<string, unknown>;
      const productId = text(row.product_id);
      const sort = num(row.sort);
      if (!productId || sort === null || !piastres(sort, SORT_MIN, SORT_MAX)) return null;
      shaped.push({ product_id: productId, sort });
    }
    return { items: shaped };
  },
  targets: async () => [],
  apply: async () => undefined,
};

/** رصيد افتتاحي: قيد واحد لكل عميل، والقيمة مش صفر (بند 1). */
const recordOpeningBalance: OpSpec = {
  kind: 'record_opening_balance',
  tables: [],
  payload: (values) => {
    const customerId = text(values.customer_id);
    const amount = num(values.amount);
    if (!customerId || amount === null || amount === 0) return null;
    if (!signedPiastres(amount, OPENING_BALANCE_MAX)) return null;
    const payload: Record<string, unknown> = { customer_id: customerId, amount };
    if ('business_date' in values) {
      if (!dateOk(values.business_date)) return null;
      payload.business_date = values.business_date;
    }
    if ('note' in values) {
      if (!noteOk(values.note)) return null;
      payload.note = values.note;
    }
    return payload;
  },
  targets: async () => [],
  apply: async () => undefined,
};

/**
 * إلغاء الرصيد الافتتاحي (قرار المالك، 24 ديسمبر): الحمولة بس، زي تسجيله.
 *
 * مفيش صف محلي بيتلمس: القيد الافتتاحي نفسه بيوصل الجهاز بالمزامنة (السيرفر
 * بيولّد `id`)، فإلغاؤه بيوصل بنفس الطريق. القيمة المتفائلة هنا كانت هتكون
 * حذف صف متزامن محليًا قبل ما السيرفر يحذفه — والفرق بينهم مش مستحق.
 * الشاشة بتخفي الزرار طول ما العملية في الطابور (`listBlockedOpeningCancelCustomerIds`).
 */
const cancelOpeningBalance: OpSpec = {
  kind: 'cancel_opening_balance',
  tables: [],
  payload: (values) => {
    const customerId = text(values.customer_id);
    const ledgerId = text(values.ledger_id);
    if (!customerId || !ledgerId) return null;
    // `ledger_id` مش زيادة: من غيره السيرفر بيحذف «أي قيد افتتاحي موجود وقت
    // الرفع»، فإلغاء قديم كان بيمسح قيد جديد صح اتسجل بعده (مراجعة ميوز، جولة 5).
    return { customer_id: customerId, ledger_id: ledgerId };
  },
  targets: async () => [],
  apply: async () => undefined,
};

export const CREATE_SPECS: OpSpec[] = [
  createProduct,
  createCustomer,
  reorderProducts,
  recordOpeningBalance,
  cancelOpeningBalance,
];
