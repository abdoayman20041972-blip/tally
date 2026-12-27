/** التحصيل وتصحيح الرصيد الافتتاحي وإلغاء التحصيل. */
import type { OpSpec } from './types';
import { num, text } from './helpers';
import { dateOk, NOTE_MAX, piastres } from './limits';
import { AMOUNT_MAX, insertRow, SALE_DEVICE_SHAPE } from './specs-sales-shared';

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

export const COLLECT_SPECS: OpSpec[] = [collectDebt, adjustBalance, voidCollection];
