/** إتمام الفاتورة: الأثر الكامل (sales + sale_payments + customer_ledger). */
import type { OpSpec, OpTarget } from './types';
import { num, text, updateRow } from './helpers';
import { dateOk, piastres } from './limits';
import {
  AMOUNT_MAX,
  BASE_REV_MAX,
  bumpRev,
  DIGEST_SHAPE,
  insertRow,
  MAX_LINES,
  SALE_DEVICE_SHAPE,
  saleTarget,
} from './specs-sales-shared';

const finalizeSale: OpSpec = {
  kind: 'finalize_sale',
  tables: ['sales', 'sale_payments', 'customer_ledger'],
  payload: (values) => {
    const saleId = text(values.sale_id);
    const device = text(values.device_code);
    const baseRev = num(values.base_rev);
    const total = num(values.total);
    const paid = num(values.paid_cash);
    const credit = num(values.on_credit);
    const count = num(values.lines_count);
    const digest = text(values.lines_digest);
    const businessDate = text(values.business_date);
    const finalizedAt = text(values.finalized_at);
    if (!saleId || !device || !businessDate || !finalizedAt || !digest) return null;
    if (baseRev === null || total === null || paid === null || credit === null || count === null) {
      return null;
    }
    if (!SALE_DEVICE_SHAPE.test(device) || !piastres(baseRev, 0, BASE_REV_MAX)) return null;
    if (!piastres(total, 0, AMOUNT_MAX) || !piastres(paid, 0, AMOUNT_MAX)) return null;
    if (!piastres(credit, 0, AMOUNT_MAX)) return null;
    if (!dateOk(businessDate) || !DIGEST_SHAPE.test(digest)) return null;
    if (count < 1 || count > MAX_LINES) return null;
    if (paid + credit !== total) return null;
    const payload: Record<string, unknown> = {
      sale_id: saleId,
      device_code: device,
      base_rev: baseRev,
      total,
      lines_count: count,
      lines_digest: digest,
      paid_cash: paid,
      on_credit: credit,
      business_date: businessDate,
      finalized_at: finalizedAt,
    };
    if (paid > 0) {
      const paymentId = text(values.payment_id);
      if (!paymentId) return null;
      payload.payment_id = paymentId;
    }
    if (credit > 0) {
      const ledgerId = text(values.ledger_entry_id);
      const customerId = text(values.customer_id);
      if (!ledgerId || !customerId) return null;
      payload.ledger_entry_id = ledgerId;
      payload.customer_id = customerId;
    } else if ('customer_id' in values && values.customer_id !== null) {
      payload.customer_id = values.customer_id;
    }
    return payload;
  },
  targets: async (_tx, values) => {
    const rows: OpTarget[] = [saleTarget(text(values.sale_id) ?? '')];
    if (num(values.paid_cash) !== null && (num(values.paid_cash) ?? 0) > 0) {
      rows.push({ table: 'sale_payments', id: text(values.payment_id) ?? '' });
    }
    if ((num(values.on_credit) ?? 0) > 0) {
      rows.push({ table: 'customer_ledger', id: text(values.ledger_entry_id) ?? '' });
    }
    return rows;
  },
  apply: async (tx, values) => {
    const saleId = text(values.sale_id) ?? '';
    const total = num(values.total) ?? 0;
    const paid = num(values.paid_cash) ?? 0;
    const credit = num(values.on_credit) ?? 0;
    const businessDate = text(values.business_date) ?? '';
    const finalizedAt = text(values.finalized_at) ?? new Date().toISOString();
    const customerId = (values.customer_id ?? null) as string | null;
    await updateRow(tx, 'sales', saleId, {
      total,
      paid_cash: paid,
      on_credit: credit,
      business_date: businessDate,
      finalized_at: finalizedAt,
      status: 'final',
      customer_id: customerId,
      over_limit: values.overLimit === true ? 1 : 0,
    });
    await bumpRev(tx, saleId);
    if (paid > 0) {
      await insertRow(tx, 'sale_payments', {
        id: text(values.payment_id),
        shop_id: text(values.shop_id),
        sale_id: saleId,
        amount: paid,
        kind: 'sale_cash',
        business_date: businessDate,
        at: finalizedAt,
        by: text(values.user_id),
        created_at: finalizedAt,
        created_by: text(values.user_id),
      });
    }
    if (credit > 0) {
      await insertRow(tx, 'customer_ledger', {
        id: text(values.ledger_entry_id),
        shop_id: text(values.shop_id),
        customer_id: customerId,
        amount: credit,
        reason: 'sale_credit',
        ref_id: saleId,
        reversed_ref_id: null,
        business_date: businessDate,
        at: finalizedAt,
        note: null,
        created_at: finalizedAt,
        created_by: text(values.user_id),
      });
    }
  },
  touched: () => [
    'total',
    'paid_cash',
    'on_credit',
    'business_date',
    'finalized_at',
    'status',
    'customer_id',
    'over_limit',
    'rev',
  ],
};

export const FINALIZE_SPECS: OpSpec[] = [finalizeSale];
