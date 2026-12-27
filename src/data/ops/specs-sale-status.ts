/** تغييرات حالة الفاتورة: الملاحظة، والاستلام (المالك)، والإلغاء. */
import type { OpSpec } from './types';
import { num, text, updateRow } from './helpers';
import { NOTE_MAX, piastres } from './limits';
import { BASE_REV_MAX, bumpRev, SALE_DEVICE_SHAPE, saleTarget } from './specs-sales-shared';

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
    if (
      values.note !== null &&
      (typeof values.note !== 'string' || values.note.length > NOTE_MAX)
    ) {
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
  touched: () => ['note', 'rev'],
};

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
  touched: () => ['owner_device_code', 'taken_over_by', 'taken_over_at', 'rev'],
};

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
  touched: () => ['status', 'voided_at', 'voided_by', 'void_reason', 'rev'],
};

export const SALE_STATUS_SPECS: OpSpec[] = [setSaleNote, takeOverOpenSale, voidOpenSale];
