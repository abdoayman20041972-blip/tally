/**
 * أنواع المرحلة 5 على البوابة — نقد الموردين وتعديل الدين والرصيد الافتتاحي.
 *
 * كل صف نقد ليه قيد دفتر مقابل (0062)، والرصيد الافتتاحي بيتكتب مرة واحدة.
 */
import type { OpSpec } from './types';
import { num, text } from './helpers';
import { AMOUNT_MAX, dateOk, piastres } from './limits';
import { optionalNote, optionalUuid, uuid } from './specs-phase5-support';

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

export const PHASE5_PAYMENT_SPECS: OpSpec[] = [
  recordSupplierPayment,
  editSupplierPayment,
  voidSupplierPayment,
  adjustSupplierDebt,
  recordSupplierOpeningBalance,
];
