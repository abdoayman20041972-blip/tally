/**
 * أنواع المرحلة 5 على البوابة: الموردين والمشتريات والدفعات والمصروفات والهالك.
 *
 * المفاتيح والحدود من عقد 0058–0060 — الملف ده مرآة الكلاينت زي `specs-phase2.ts`،
 * و`tests/unit/op-contract-parity.test.ts` بيقارن الأنواع ومفاتيحها بالـmigrations.
 *
 * **قرار الكتابة المتفائلة (مسجّل في DECISIONS.md):** الصفوف اللي مش شايلة فلوس
 * (مورد، فئة مصروف، مصروف، هالك) بتتكتب محليًا فورًا. أما المشتريات والدفعات
 * وقائمة الرصيد فالسيرفر هو اللي بيكتبها: قيد الدفتر وإشارته قاعدة واحدة في
 * 0062، ونسخها على الكلاينت معناه قاعدتين بيختلفوا مع الوقت. الصفوف دي بتظهر في
 * «مستني الرفع» لحد ما تنزل بالمزامنة.
 */
import type { OpSpec } from './types';
import { bool, num, text, updateRow } from './helpers';
import { dateOk, NAME_MAX, noteOk, phoneOk, piastres, UNITS } from './limits';

const AMOUNT_MAX = 100000000;
const QTY_MAX = 1000000;

function uuid(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  return /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(value)
    ? value
    : null;
}

function optionalNote(value: unknown): boolean {
  return value === null || value === undefined || noteOk(value);
}

const createSupplier: OpSpec = {
  kind: 'create_supplier',
  tables: ['suppliers'],
  payload: (values) => {
    const supplierId = uuid(values.supplier_id);
    const name = text(values.name);
    if (!supplierId || !name || name.trim().length === 0 || name.trim().length > NAME_MAX)
      return null;
    if ('phone' in values && values.phone !== null && !phoneOk(values.phone)) return null;
    if ('note' in values && !optionalNote(values.note)) return null;
    return {
      supplier_id: supplierId,
      name: name.trim(),
      phone: values.phone ?? null,
      note: values.note ?? null,
    };
  },
  targets: async () => [],
  apply: async (tx, values) => {
    await tx.execute(
      // `created_by` مش بيتكتب هنا: مفيش مستخدم في الحمولة (السيرفر بيحطه من
      // الجلسة)، والصف اللي بينزل بالمزامنة بيجيب القيمة الصح.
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
    const payload: Record<string, unknown> = { supplier_id: supplierId, base_rev: base };
    if ('name' in values) {
      const name = text(values.name);
      if (!name || name.trim().length === 0 || name.trim().length > NAME_MAX) return null;
      payload.name = name.trim();
    }
    if ('phone' in values) {
      if (values.phone !== null && !phoneOk(values.phone)) return null;
      payload.phone = values.phone;
    }
    if ('note' in values) {
      if (!optionalNote(values.note)) return null;
      payload.note = values.note;
    }
    if (Object.keys(payload).length === 2) return null;
    return payload;
  },
  targets: async (_tx, values) => [{ table: 'suppliers', id: String(values.supplier_id) }],
  apply: async (tx, values, targets) => {
    const columns: Record<string, unknown> = {};
    for (const key of ['name', 'phone', 'note']) {
      if (key in values) columns[key] = values[key];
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
    if (!purchaseId || !supplierId) return null;
    if (!dateOk(values.business_date)) return null;
    if (total === null || !piastres(total, 1, AMOUNT_MAX)) return null;
    if (paid === null || !piastres(paid, 0, AMOUNT_MAX)) return null;
    for (const key of ['heads', 'net_grams'] as const) {
      if (key in values) {
        const value = num(values[key]);
        if (value === null || !piastres(value, 0, key === 'heads' ? 100000 : 10000000)) return null;
      }
    }
    if ('price_per_kg' in values) {
      const price = num(values.price_per_kg);
      if (price === null || !piastres(price, 0, 10000000)) return null;
    }
    if (paid > 0 && !uuid(values.payment_id)) return null;
    if ('note' in values && !optionalNote(values.note)) return null;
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
    const payload: Record<string, unknown> = { purchase_id: purchaseId, base_rev: base };
    if ('supplier_id' in values) {
      const supplierId = uuid(values.supplier_id);
      if (!supplierId) return null;
      payload.supplier_id = supplierId;
    }
    if ('total' in values) {
      const total = num(values.total);
      if (total === null || !piastres(total, 1, AMOUNT_MAX)) return null;
      payload.total = total;
    }
    for (const key of ['heads', 'net_grams', 'price_per_kg'] as const) {
      if (key in values) {
        const value = num(values[key]);
        const max = key === 'heads' ? 100000 : 10000000;
        if (value === null || !piastres(value, 0, max)) return null;
        payload[key] = value;
      }
    }
    if ('settle' in values) {
      if (values.settle !== 'refund' && values.settle !== 'credit') return null;
      payload.settle = values.settle;
    }
    if ('refund_amount' in values) {
      const refund = num(values.refund_amount);
      if (refund === null || !piastres(refund, 0, AMOUNT_MAX)) return null;
      payload.refund_amount = refund;
    }
    if ('reason' in values) {
      if (!optionalNote(values.reason)) return null;
      payload.reason = values.reason;
    }
    return payload;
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
    const payload: Record<string, unknown> = {
      purchase_id: purchaseId,
      base_rev: base,
      settle: values.settle,
    };
    if ('refund_amount' in values) {
      const refund = num(values.refund_amount);
      if (refund === null || !piastres(refund, 0, AMOUNT_MAX)) return null;
      payload.refund_amount = refund;
    }
    if ('reason' in values) {
      if (!optionalNote(values.reason)) return null;
      payload.reason = values.reason;
    }
    return payload;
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
    if ('purchase_id' in values && values.purchase_id !== null && !uuid(values.purchase_id))
      return null;
    if ('note' in values && !optionalNote(values.note)) return null;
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
    if ('reason' in values && !optionalNote(values.reason)) return null;
    return {
      payment_id: paymentId,
      base_rev: base,
      amount,
      reason: values.reason ?? null,
    };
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
    if ('reason' in values && !optionalNote(values.reason)) return null;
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
    if ('note' in values && !optionalNote(values.note)) return null;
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
    if ('note' in values && !optionalNote(values.note)) return null;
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
    const payload: Record<string, unknown> = { expense_id: expenseId, base_rev: base };
    if ('category_id' in values) {
      const categoryId = uuid(values.category_id);
      if (!categoryId) return null;
      payload.category_id = categoryId;
    }
    if ('amount' in values) {
      const amount = num(values.amount);
      if (amount === null || !piastres(amount, 1, AMOUNT_MAX)) return null;
      payload.amount = amount;
    }
    if ('business_date' in values) {
      if (!dateOk(values.business_date)) return null;
      payload.business_date = values.business_date;
    }
    if ('note' in values) {
      if (!optionalNote(values.note)) return null;
      payload.note = values.note;
    }
    if ('reason' in values) {
      if (!optionalNote(values.reason)) return null;
      payload.reason = values.reason;
    }
    return payload;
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
    if ('reason' in values && !optionalNote(values.reason)) return null;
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
    if ('note' in values && !optionalNote(values.note)) return null;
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
    if ('note' in values && !optionalNote(values.note)) return null;
    return {
      waste_id: wasteId,
      correction_of: correctionOf,
      base_rev: base,
      qty,
      unit: values.unit,
      note: values.note ?? null,
    };
  },
  targets: async (_tx, values) => [{ table: 'waste_logs', id: String(values.correction_of) }],
  apply: async () => undefined,
};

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
