/**
 * أنواع المرحلة 5 على البوابة — المصروفات وفئاتها والهالك.
 *
 * الهالك كمية بس: مفيش مبلغ في الحمولة (بند 1)، والتصحيح بيشاور على الأصل.
 */
import type { OpSpec } from './types';
import { bool, num, text, updateRow } from './helpers';
import { AMOUNT_MAX, dateOk, NAME_MAX, piastres, QTY_MAX, UNITS } from './limits';
import {
  optionalAmount,
  optionalDate,
  optionalNote,
  optionalUuid,
  uuid,
} from './specs-phase5-support';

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

export const PHASE5_EXPENSES_SPECS: OpSpec[] = [
  recordExpense,
  editExpense,
  voidExpense,
  createExpenseCategory,
  setExpenseCategoryActive,
  recordWaste,
  correctWaste,
];
