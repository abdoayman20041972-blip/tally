/**
 * أنواع المرحلة 5 على البوابة — الموردون والمشتريات والدفعات والدين.
 *
 * **قاعدة الحمولة:** كل مفتاح في عقد النوع بيتبعت دايمًا، والقيمة `null` معناها
 * «مفيش» — وده اللي بيخلي المقارنة مع العقد مقارنة مجموعات بالظبط. في التعديل
 * `null` معناها «سيب القيمة زي ما هي»، وفي `phone`/`note` في المورد معناها «امسحها».
 *
 * **الكتابة المتفائلة:** المورد بيتكتب محليًا فورًا. المشتريات والدفعات وقيد
 * الدفتر السيرفر هو اللي بيكتبها — قاعدة الإشارة في 0062 مصدر واحد (DECISIONS.md).
 */
import type { OpSpec } from './types';
import { bool, num, text, updateRow } from './helpers';
import {
  AMOUNT_MAX,
  GRAMS_MAX,
  HEADS_MAX,
  dateOk,
  NAME_MAX,
  piastres,
  PRICE_PER_KG_MAX,
} from './limits';
import {
  optionalAmount,
  optionalName,
  optionalNote,
  optionalPhone,
  optionalUuid,
  uuid,
} from './specs-phase5-support';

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
        // '' = «مفيش» زي null بالحرف (جولة موس، متوسط-5).
        values.phone === '' || values.phone == null ? null : String(values.phone),
        values.note === '' || values.note == null ? null : String(values.note),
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
      // `null` = سيب القيمة زي ما هي، و`''` = امسحها (عقد 0058/0059). القيمة
      // الفاضية كانت بتتخطى هنا، فالمسح ما كانش بيبان محليًا قبل المزامنة.
      if (values[key] === undefined || values[key] === null) continue;
      columns[key] = values[key] === '' ? null : values[key];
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

export const PHASE5_MONEY_SPECS: OpSpec[] = [
  createSupplier,
  updateSupplier,
  setSupplierActive,
  recordPurchase,
  editPurchase,
  voidPurchase,
];
