import { describe, expect, it } from 'vitest';
import { compareReview, type ReviewItem } from '../../src/domain/review-ops';

/**
 * بطاقات المرحلة 4 لازم تعرض الفلوس اللي المالك بيقرر عليها: الرد النقدي،
 * ومبلغ قيد التحصيل وعميله، والحالة بالعربي (مراجعة ميوز، جولة 4 عالي-7).
 */

function item(overrides: Partial<ReviewItem>): ReviewItem {
  return {
    opId: 'op-1',
    kind: 'edit_sale',
    reason: 'stale_base',
    byName: 'عبده',
    performedAt: '2026-12-24T08:00:00.000Z',
    note: null,
    payload: {},
    before: null,
    ...overrides,
  };
}

const saleTables = {
  tables: {
    sales: [{ id: 's1', total: 10000, paid_cash: 10000, on_credit: 0, customer_id: 'c1' }],
    sale_lines: [{ id: 'l1', sale_id: 's1', removed_at: null }],
  },
};

describe('بطاقات المرحلة 4', () => {
  it('التعديل بيعرض الرد النقدي لما التسوية refund', () => {
    const rows = compareReview(
      item({
        payload: {
          total: 9000,
          paid_cash: 8000,
          on_credit: 1000,
          lines: [{ removed: false }],
          settle: 'refund',
          refund_amount: 1000,
          customer_id: 'c1',
        },
        before: saleTables,
      }),
      { c1: 'أحمد' },
    );
    const refund = rows.find((row) => row.labelKey === 'reviewRefundCash');
    expect(refund?.after).toEqual({ kind: 'money', piastres: 1000 });
  });

  it('تغيير العميل جوه التعديل بيبان على البطاقة', () => {
    const rows = compareReview(
      item({
        payload: { total: 10000, paid_cash: 0, on_credit: 10000, lines: [], customer_id: 'c2' },
        before: saleTables,
      }),
      { c1: 'أحمد', c2: 'منى' },
    );
    const customer = rows.find((row) => row.labelKey === 'reviewCustomer');
    expect(customer?.before).toEqual({ kind: 'text', text: 'أحمد' });
    expect(customer?.after).toEqual({ kind: 'text', text: 'منى' });
  });

  it('الإلغاء بيعرض النقدي المسترد وحالة عربية بدل void الخام', () => {
    const rows = compareReview(
      item({ kind: 'void_sale', payload: { sale_id: 's1' }, before: saleTables }),
    );
    expect(rows.find((row) => row.labelKey === 'reviewSaleStatus')?.after).toEqual({
      kind: 'text',
      text: 'ملغية',
    });
    expect(rows.find((row) => row.labelKey === 'reviewVoidCashBack')?.after).toEqual({
      kind: 'money',
      piastres: 10000,
    });
    expect(rows.find((row) => row.labelKey === 'reviewSaleTotal')?.after).toEqual({
      kind: 'empty',
    });
  });

  it('قرار credit بيبان كرصيد دائن، ومبلغ الرد المش منفذ بيتقال صراحة', () => {
    const rows = compareReview(
      item({
        payload: {
          total: 9000,
          paid_cash: 9000,
          on_credit: 0,
          lines: [],
          settle: 'credit',
          refund_amount: 700,
          customer_id: 'c1',
        },
        before: saleTables,
      }),
      { c1: 'أحمد' },
    );
    // صف الرصيد الدائن الافتراضي اتشال (جولة 7): مفيش صف تسوية بلا فائدة.
    expect(rows.find((row) => row.labelKey === 'reviewSettleCredit')).toBeUndefined();
    expect(rows.find((row) => row.labelKey === 'reviewRefundSkipped')?.after).toEqual({
      kind: 'money',
      piastres: 700,
    });
    expect(rows.find((row) => row.labelKey === 'reviewRefundCash')).toBeUndefined();
  });

  it('فاتورة نقدية بلا عميل ما بتعرضش صف تسوية أصلاً', () => {
    const rows = compareReview(
      item({
        payload: {
          total: 9000,
          paid_cash: 9000,
          on_credit: 0,
          lines: [],
          settle: 'credit',
          refund_amount: 0,
          customer_id: null,
        },
        before: saleTables,
      }),
    );
    expect(rows.find((row) => row.labelKey === 'reviewSettleCredit')).toBeUndefined();
  });

  it('معاينة السيرفر بتحط الفائض والرد والباقي والمستلم على البطاقة', () => {
    // 0079: الأرقام من السيرفر، مش من الحمولة.
    const rows = compareReview(
      item({
        payload: {
          total: 0,
          paid_cash: 0,
          on_credit: 0,
          lines: [],
          customer_id: 'c2',
          settle: 'credit',
        },
        before: {
          ...saleTables,
          settlement: {
            surplus: 25000,
            refund: 10000,
            credit_left: 15000,
            settle: 'refund',
            customer_id: 'c1',
          },
        },
      }),
      { c1: 'أحمد', c2: 'منى' },
    );
    expect(rows.find((row) => row.labelKey === 'reviewSurplus')?.after).toEqual({
      kind: 'money',
      piastres: 25000,
    });
    expect(rows.find((row) => row.labelKey === 'reviewRefundCash')?.after).toEqual({
      kind: 'money',
      piastres: 10000,
    });
    expect(rows.find((row) => row.labelKey === 'reviewSettleCredit')?.after).toEqual({
      kind: 'money',
      piastres: 15000,
    });
    expect(rows.find((row) => row.labelKey === 'reviewRecipient')?.after).toEqual({
      kind: 'text',
      text: 'أحمد',
    });
  });

  it('معاينة بفائض صفر ما بتضيفش صف فائض بس المستلم بيفضل', () => {
    const rows = compareReview(
      item({
        payload: { total: 9000, paid_cash: 9000, on_credit: 0, lines: [], settle: 'credit' },
        before: {
          ...saleTables,
          settlement: {
            surplus: 0,
            refund: 0,
            credit_left: 0,
            refund_requested: 0,
            settle: 'credit',
            customer_id: 'c1',
          },
        },
      }),
      { c1: 'أحمد' },
    );
    expect(rows.find((row) => row.labelKey === 'reviewSurplus')).toBeUndefined();
    expect(rows.find((row) => row.labelKey === 'reviewRecipient')?.after).toEqual({
      kind: 'text',
      text: 'أحمد',
    });
  });

  it('credit مع مبلغ رد: السيرفر بينفذ صفر، فما فيش ادعاء رفض', () => {
    const rows = compareReview(
      item({
        payload: { total: 9000, paid_cash: 9000, on_credit: 0, lines: [], settle: 'credit' },
        before: {
          ...saleTables,
          settlement: {
            surplus: 25000,
            refund: 0,
            credit_left: 25000,
            refund_requested: 40000,
            settle: 'credit',
            customer_id: 'c1',
          },
        },
      }),
      { c1: 'أحمد' },
    );
    expect(rows.find((row) => row.labelKey === 'reviewRefundTooBig')).toBeUndefined();
    expect(rows.find((row) => row.labelKey === 'reviewRefundSkipped')?.after).toEqual({
      kind: 'money',
      piastres: 40000,
    });
  });

  it('بطاقة التحصيل بتعرض مبلغ القيد وعميله من current', () => {
    const rows = compareReview(
      item({
        kind: 'void_collection',
        payload: { entry_id: 'e1', reason: 'تحصيل غلط' },
        before: {
          tables: { customer_ledger: [{ id: 'e1', customer_id: 'c1', amount: 5000 }] },
        },
      }),
      { c1: 'أحمد' },
    );
    expect(rows.find((row) => row.labelKey === 'reviewAmount')?.before).toEqual({
      kind: 'money',
      piastres: 5000,
    });
    expect(rows.find((row) => row.labelKey === 'reviewCustomer')?.before).toEqual({
      kind: 'text',
      text: 'أحمد',
    });
  });

  it('المسامحة بتعرض العميل والمبلغ اللي بيتشال', () => {
    const rows = compareReview(
      item({
        kind: 'forgive_customer_debt',
        payload: { customer_id: 'c1', amount: 2500, reason: 'سماح' },
        before: { tables: { customers: [{ id: 'c1', name: 'أحمد' }] } },
      }),
      { c1: 'أحمد' },
    );
    expect(rows.find((row) => row.labelKey === 'reviewCustomer')?.after).toEqual({
      kind: 'text',
      text: 'أحمد',
    });
    expect(rows.find((row) => row.labelKey === 'reviewAmount')?.after).toEqual({
      kind: 'money',
      piastres: 2500,
    });
  });
});
