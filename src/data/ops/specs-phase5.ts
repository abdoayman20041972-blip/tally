/**
 * أنواع المرحلة 5 على البوابة: الموردين والمشتريات والدفعات والمصروفات والهالك.
 *
 * المفاتيح والحدود من عقد 0058–0060 — الملف ده مرآة الكلاينت زي `specs-phase2.ts`،
 * و`tests/unit/op-contract-parity.test.ts` بيقارن الأنواع ومفاتيحها بالـmigrations.
 *
 * **قاعدة الحمولة:** كل مفتاح في عقد النوع بيتبعت دايمًا، والقيمة `null` معناها
 * «مفيش» — وده اللي بيخلي المقارنة مع العقد مقارنة مجموعات بالظبط، مش «باين ولا
 * لأ». في التعديل `null` معناها «سيب القيمة زي ما هي»، وفي `phone`/`note` في
 * المورد معناها «امسحها».
 *
 * **قرار الكتابة المتفائلة (مسجّل في DECISIONS.md):** الصفوف اللي مش شايلة فلوس
 * (مورد، فئة مصروف) بتتكتب محليًا فورًا. أما المشتريات والدفعات وقيد الدفتر
 * فالسيرفر هو اللي بيكتبها: قاعدة الإشارة في 0062 مصدر واحد، ونسخها على الكلاينت
 * معناه قاعدتين بيختلفوا مع الوقت. الصفوف دي بتظهر «مستنية الرفع» لحد المزامنة.
 */
import type { OpSpec } from './types';
import { bool, num, text, updateRow } from './helpers';
import {
  AMOUNT_MAX,
  BASE_REV_MAX,
  dateOk,
  GRAMS_MAX,
  HEADS_MAX,
  NAME_MAX,
  noteOk,
  PHONE_MAX,
  PHONE_MIN,
  PHONE_SHAPE,
  piastres,
  PRICE_PER_KG_MAX,
  QTY_MAX,
  UNITS,
} from './limits';

function uuid(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  return /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(value)
    ? value
    : null;
}

/** `null` أو نص ≤ 500 — نفس `is_valid_optional_text` على السيرفر. */
function optionalNote(value: unknown): boolean {
  return value === null || value === undefined || noteOk(value);
}

/** هاتف: `null` مسموحة، وغير كده 3..32 بالشكل المسموح. */
function optionalPhone(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return trimmed.length >= PHONE_MIN && trimmed.length <= PHONE_MAX && PHONE_SHAPE.test(trimmed);
}

function optionalName(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  const name = text(value);
  return name !== null && name.trim().length > 0 && name.trim().length <= NAME_MAX;
}

function optionalAmount(value: unknown, min: number, max: number): boolean {
  if (value === null || value === undefined) return true;
  return piastres(value, min, max);
}

function optionalDate(value: unknown): boolean {
  return value === null || value === undefined || dateOk(value);
}

function optionalUuid(value: unknown): boolean {
  return value === null || value === undefined || uuid(value) !== null;
}

const createSupplier: OpSpec = {
  kind: 'create_supplier',
  tables: ['suppliers'],
  payload: (values) => {
    const supplierId = uuid(values.supplier_id);
    const name = text(values.name);
    if (!supplierId || !name || name.trim().length === 0 || name.trim().length > NAME_MAX)
      return null;
    if (!optionalPhone(values.phone) || !optionalNote(values.note)) return null;
    return {
      supplier_id: supplierId,
      name: name.trim(),
      phone: values.phone ?? null,
      note: values.note ?? null,
    };
  },
  targets: async () => [],
  apply: async (tx, values) => {
    // `created_by` مش بيتكتب هنا: مفيش مستخدم في الحمولة (السيرفر بيحطه من
    // الجلسة)، والصف اللي بينزل بالمزامنة بيجيب القيمة الصح.
    await tx.execute(
      `INSERT INTO suppliers (id, shop_id, name, phone, note, active, rev)
       VALUES (?, ?, ?, ?, ?, 1, 0)`,
      [
        String(values.supplier_id),
        String(values.shop_id),
        String(values.name).trim(),
        (values.phone as string | null) ?? null,
        (values.note as string | null) ?? null,
      ],
    );
  },
};

const updateSupplier: OpSpec = {
  kind: 'update_supplier',
  tables: ['suppliers'],
  touched: (values) => ['name', 'phone', 'note'].filter((key) => key in values),
  payload: (values) => {
    const supplierId = uuid(values.supplier_id);
    const base = num(values.base_rev);
    if (!supplierId || base === null || base < 0) return null;
    if (!optionalName(values.name) || !optionalPhone(values.phone) || !optionalNote(values.note)) {
      return null;
    }
    if (values.name == null && !('phone' in values) && !('note' in values)) return null;
    return {
      supplier_id: supplierId,
      base_rev: base,
      name: values.name ?? null,
      phone: values.phone ?? null,
      note: values.note ?? null,
    };
  },
  targets: async (_tx, values) => [{ table: 'suppliers', id: String(values.supplier_id) }],
  apply: async (tx, values, targets) => {
    const columns: Record<string, unknown> = {};
    for (const key of ['name', 'phone', 'note']) {
      if (values[key] !== undefined && values[key] !== null) columns[key] = values[key];
    }
    for (const target of targets) await updateRow(tx, target.table, target.id, columns);
  },
};

const setSupplierActive: OpSpec = {
  kind: 'set_supplier_active',
  tables: ['suppliers'],
  touched: () => ['active'],
  payload: (values) => {
    const supplierId = uuid(values.supplier_id);
    const base = num(values.base_rev);
    const active = bool(values.active);
    if (!supplierId || base === null || base < 0 || active === null) return null;
    return { supplier_id: supplierId, base_rev: base, active };
  },
  targets: async (_tx, values) => [{ table: 'suppliers', id: String(values.supplier_id) }],
  apply: async (tx, values, targets) => {
    for (const target of targets) {
      await updateRow(tx, target.table, target.id, { active: values.active === true ? 1 : 0 });
    }
  },
};

/** مشتريات: الرأس بس (رؤوس/وزن صافي/سعر الكيلو/الإجمالي) — نفس أعمدة 0001. */
const recordPurchase: OpSpec = {
  kind: 'record_purchase',
  tables: [],
  payload: (values) => {
    const purchaseId = uuid(values.purchase_id);
    const supplierId = uuid(values.supplier_id);
    const total = num(values.total);
    const paid = num(values.paid ?? 0);
    if (!purchaseId || !supplierId || !dateOk(values.business_date)) return null;
    if (total === null || !piastres(total, 1, AMOUNT_MAX)) return null;
    if (paid === null || !piastres(paid, 0, AMOUNT_MAX)) return null;
    if (!optionalAmount(values.heads, 0, HEADS_MAX)) return null;
    if (!optionalAmount(values.net_grams, 0, GRAMS_MAX)) return null;
    if (!optionalAmount(values.price_per_kg, 0, PRICE_PER_KG_MAX)) return null;
    if (paid > 0 && !uuid(values.payment_id)) return null;
    if (!optionalNote(values.note)) return null;
    return {
      purchase_id: purchaseId,
      supplier_id: supplierId,
      business_date: values.business_date,
      heads: values.heads ?? 0,
      net_grams: values.net_grams ?? 0,
      price_per_kg: values.price_per_kg ?? 0,
      total,
      paid,
      payment_id: values.payment_id ?? null,
      note: values.note ?? null,
    };
  },
  targets: async () => [],
  apply: async () => undefined,
};

const editPurchase: OpSpec = {
  kind: 'edit_purchase',
  tables: [],
  payload: (values) => {
    const purchaseId = uuid(values.purchase_id);
    const base = num(values.base_rev);
    if (!purchaseId || base === null || base < 0) return null;
    if (!optionalUuid(values.supplier_id)) return null;
    if (!optionalAmount(values.total, 1, AMOUNT_MAX)) return null;
    if (!optionalAmount(values.heads, 0, HEADS_MAX)) return null;
    if (!optionalAmount(values.net_grams, 0, GRAMS_MAX)) return null;
    if (!optionalAmount(values.price_per_kg, 0, PRICE_PER_KG_MAX)) return null;
    if (!optionalAmount(values.refund_amount, 0, AMOUNT_MAX)) return null;
    if (values.settle != null && values.settle !== 'refund' && values.settle !== 'credit')
      return null;
    if (!optionalNote(values.reason)) return null;
    return {
      purchase_id: purchaseId,
      base_rev: base,
      supplier_id: values.supplier_id ?? null,
      heads: values.heads ?? null,
      net_grams: values.net_grams ?? null,
      price_per_kg: values.price_per_kg ?? null,
      total: values.total ?? null,
      settle: values.settle ?? null,
      refund_amount: values.refund_amount ?? null,
      reason: values.reason ?? null,
    };
  },
  targets: async () => [],
  apply: async () => undefined,
};

const voidPurchase: OpSpec = {
  kind: 'void_purchase',
  tables: [],
  payload: (values) => {
    const purchaseId = uuid(values.purchase_id);
    const base = num(values.base_rev);
    if (!purchaseId || base === null || base < 0) return null;
    if (values.settle !== 'refund' && values.settle !== 'credit') return null;
    if (!optionalAmount(values.refund_amount, 0, AMOUNT_MAX)) return null;
    if (!optionalNote(values.reason)) return null;
    return {
      purchase_id: purchaseId,
      base_rev: base,
      settle: values.settle,
      refund_amount: values.refund_amount ?? null,
      reason: values.reason ?? null,
    };
  },
  targets: async () => [],
  apply: async () => undefined,
};

const recordSupplierPayment: OpSpec = {
  kind: 'record_supplier_payment',
  tables: [],
  payload: (values) => {
    const paymentId = uuid(values.payment_id);
    const supplierId = uuid(values.supplier_id);
    const amount = num(values.amount);
    if (!paymentId || !supplierId || !dateOk(values.business_date)) return null;
    if (amount === null || !piastres(amount, 1, AMOUNT_MAX)) return null;
    if (!optionalUuid(values.purchase_id) || !optionalNote(values.note)) return null;
    return {
      payment_id: paymentId,
      supplier_id: supplierId,
      purchase_id: values.purchase_id ?? null,
      amount,
      business_date: values.business_date,
      note: values.note ?? null,
    };
  },
  targets: async () => [],
  apply: async () => undefined,
};

const editSupplierPayment: OpSpec = {
  kind: 'edit_supplier_payment',
  tables: [],
  payload: (values) => {
    const paymentId = uuid(values.payment_id);
    const base = num(values.base_rev);
    const amount = num(values.amount);
    if (!paymentId || base === null || base < 0) return null;
    if (amount === null || !piastres(amount, 1, AMOUNT_MAX)) return null;
    if (!optionalNote(values.reason)) return null;
    return { payment_id: paymentId, base_rev: base, amount, reason: values.reason ?? null };
  },
  targets: async () => [],
  apply: async () => undefined,
};

const voidSupplierPayment: OpSpec = {
  kind: 'void_supplier_payment',
  tables: [],
  payload: (values) => {
    const paymentId = uuid(values.payment_id);
    const base = num(values.base_rev);
    if (!paymentId || base === null || base < 0) return null;
    if (!optionalNote(values.reason)) return null;
    return { payment_id: paymentId, base_rev: base, reason: values.reason ?? null };
  },
  targets: async () => [],
  apply: async () => undefined,
};

const adjustSupplierDebt: OpSpec = {
  kind: 'adjust_supplier_debt',
  tables: [],
  payload: (values) => {
    const supplierId = uuid(values.supplier_id);
    const amount = num(values.amount);
    const reason = text(values.reason);
    if (!supplierId || !dateOk(values.business_date)) return null;
    if (
      amount === null ||
      !Number.isInteger(amount) ||
      amount === 0 ||
      Math.abs(amount) > AMOUNT_MAX
    ) {
      return null;
    }
    if (!reason || reason.trim().length === 0 || reason.trim().length > 500) return null;
    return {
      supplier_id: supplierId,
      amount,
      reason: reason.trim(),
      business_date: values.business_date,
    };
  },
  targets: async () => [],
  apply: async () => undefined,
};

const recordSupplierOpeningBalance: OpSpec = {
  kind: 'record_supplier_opening_balance',
  tables: [],
  payload: (values) => {
    const entryId = uuid(values.entry_id);
    const supplierId = uuid(values.supplier_id);
    const amount = num(values.amount);
    if (!entryId || !supplierId || !dateOk(values.business_date)) return null;
    if (
      amount === null ||
      !Number.isInteger(amount) ||
      amount === 0 ||
      Math.abs(amount) > AMOUNT_MAX
    ) {
      return null;
    }
    if (!optionalNote(values.note)) return null;
    return {
      entry_id: entryId,
      supplier_id: supplierId,
      amount,
      business_date: values.business_date,
      note: values.note ?? null,
    };
  },
  targets: async () => [],
  apply: async () => undefined,
};

const recordExpense: OpSpec = {
  kind: 'record_expense',
  tables: ['expenses'],
  payload: (values) => {
    const expenseId = uuid(values.expense_id);
    const categoryId = uuid(values.category_id);
    const amount = num(values.amount);
    if (!expenseId || !categoryId || !dateOk(values.business_date)) return null;
    if (amount === null || !piastres(amount, 1, AMOUNT_MAX)) return null;
    if (!optionalNote(values.note)) return null;
    return {
      expense_id: expenseId,
      category_id: categoryId,
      amount,
      business_date: values.business_date,
      note: values.note ?? null,
    };
  },
  targets: async () => [],
  apply: async () => undefined,
};

const editExpense: OpSpec = {
  kind: 'edit_expense',
  tables: ['expenses'],
  payload: (values) => {
    const expenseId = uuid(values.expense_id);
    const base = num(values.base_rev);
    if (!expenseId || base === null || base < 0) return null;
    if (!optionalUuid(values.category_id)) return null;
    if (!optionalAmount(values.amount, 1, AMOUNT_MAX)) return null;
    if (!optionalDate(values.business_date)) return null;
    if (!optionalNote(values.note) || !optionalNote(values.reason)) return null;
    return {
      expense_id: expenseId,
      base_rev: base,
      category_id: values.category_id ?? null,
      amount: values.amount ?? null,
      business_date: values.business_date ?? null,
      note: values.note ?? null,
      reason: values.reason ?? null,
    };
  },
  targets: async (_tx, values) => [{ table: 'expenses', id: String(values.expense_id) }],
  apply: async () => undefined,
};

const voidExpense: OpSpec = {
  kind: 'void_expense',
  tables: ['expenses'],
  payload: (values) => {
    const expenseId = uuid(values.expense_id);
    const base = num(values.base_rev);
    if (!expenseId || base === null || base < 0) return null;
    if (!optionalNote(values.reason)) return null;
    return { expense_id: expenseId, base_rev: base, reason: values.reason ?? null };
  },
  targets: async (_tx, values) => [{ table: 'expenses', id: String(values.expense_id) }],
  apply: async () => undefined,
};

const createExpenseCategory: OpSpec = {
  kind: 'create_expense_category',
  tables: ['expense_categories'],
  payload: (values) => {
    const categoryId = uuid(values.category_id);
    const name = text(values.name);
    if (!categoryId || !name || name.trim().length === 0 || name.trim().length > NAME_MAX)
      return null;
    return { category_id: categoryId, name: name.trim() };
  },
  targets: async () => [],
  apply: async (tx, values) => {
    await tx.execute(
      `INSERT INTO expense_categories (id, shop_id, name, active, rev)
       VALUES (?, ?, ?, 1, 0)`,
      [String(values.category_id), String(values.shop_id), String(values.name).trim()],
    );
  },
};

const setExpenseCategoryActive: OpSpec = {
  kind: 'set_expense_category_active',
  tables: ['expense_categories'],
  touched: () => ['active'],
  payload: (values) => {
    const categoryId = uuid(values.category_id);
    const base = num(values.base_rev);
    const active = bool(values.active);
    if (!categoryId || base === null || base < 0 || active === null) return null;
    return { category_id: categoryId, base_rev: base, active };
  },
  targets: async (_tx, values) => [{ table: 'expense_categories', id: String(values.category_id) }],
  apply: async (tx, values, targets) => {
    for (const target of targets) {
      await updateRow(tx, target.table, target.id, { active: values.active === true ? 1 : 0 });
    }
  },
};

const recordWaste: OpSpec = {
  kind: 'record_waste',
  tables: ['waste_logs'],
  payload: (values) => {
    const wasteId = uuid(values.waste_id);
    const productId = uuid(values.product_id);
    const qty = num(values.qty);
    if (!wasteId || !productId) return null;
    if (qty === null || !piastres(qty, 1, QTY_MAX)) return null;
    if (typeof values.unit !== 'string' || !(UNITS as readonly string[]).includes(values.unit)) {
      return null;
    }
    if (!optionalNote(values.note)) return null;
    return {
      waste_id: wasteId,
      product_id: productId,
      qty,
      unit: values.unit,
      note: values.note ?? null,
    };
  },
  targets: async () => [],
  apply: async () => undefined,
};

const correctWaste: OpSpec = {
  kind: 'correct_waste',
  tables: ['waste_logs'],
  payload: (values) => {
    const wasteId = uuid(values.waste_id);
    const correctionOf = uuid(values.correction_of);
    const base = num(values.base_rev);
    const qty = num(values.qty);
    if (!wasteId || !correctionOf || base === null || base < 0) return null;
    if (qty === null || !piastres(qty, 1, QTY_MAX)) return null;
    if (typeof values.unit !== 'string' || !(UNITS as readonly string[]).includes(values.unit)) {
      return null;
    }
    if (!optionalNote(values.note)) return null;
    return {
      waste_id: wasteId,
      base_rev: base,
      correction_of: correctionOf,
      qty,
      unit: values.unit,
      note: values.note ?? null,
    };
  },
  targets: async (_tx, values) => [{ table: 'waste_logs', id: String(values.correction_of) }],
  apply: async () => undefined,
};

/** سقف `base_rev` على الكلاينت — نفس حد `is_valid_piastres(base_rev, 0, 100000000)`. */
export const BASE_REV_LIMIT = BASE_REV_MAX;

export const PHASE5_SPECS: OpSpec[] = [
  createSupplier,
  updateSupplier,
  setSupplierActive,
  recordPurchase,
  editPurchase,
  voidPurchase,
  recordSupplierPayment,
  editSupplierPayment,
  voidSupplierPayment,
  adjustSupplierDebt,
  recordSupplierOpeningBalance,
  recordExpense,
  editExpense,
  voidExpense,
  createExpenseCategory,
  setExpenseCategoryActive,
  recordWaste,
  correctWaste,
];
