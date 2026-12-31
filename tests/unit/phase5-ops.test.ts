import { describe, expect, it } from 'vitest';
import { PHASE5_SPECS } from '../../src/data/ops/specs-phase5';

/**
 * حمولات المرحلة 5 على البوابة (0058–0060): كل نوع بيبني مفاتيحه كاملة،
 * والقيم الغلط بترجع `null` (يعني `bad-values` من البوابة قبل أي كتابة).
 */
const SUPPLIER = '11111111-1111-4111-8111-111111111111';
const PURCHASE = '22222222-2222-4222-8222-222222222222';
const PAYMENT = '33333333-3333-4333-8333-333333333333';
const CATEGORY = '66666666-6666-4666-8666-666666666666';
const PRODUCT = '88888888-8888-4888-8888-888888888888';
const WASTE = '77777777-7777-4777-8777-777777777777';

function spec(kind: string) {
  const found = PHASE5_SPECS.find((entry) => entry.kind === kind);
  if (!found) throw new Error(`missing spec: ${kind}`);
  return found;
}

describe('حمولات المرحلة 5', () => {
  it('18 نوع في السجل', () => {
    expect(PHASE5_SPECS).toHaveLength(18);
  });

  it('مورد جديد: كل مفاتيح العقد موجودة', () => {
    const payload = spec('create_supplier').payload({
      supplier_id: SUPPLIER,
      name: ' مورد ',
      phone: null,
      note: null,
    });
    expect(payload).toEqual({
      supplier_id: SUPPLIER,
      name: 'مورد',
      phone: null,
      note: null,
    });
  });

  it('مورد جديد: اسم فاضي أو تليفون غلط = مرفوض', () => {
    expect(spec('create_supplier').payload({ supplier_id: SUPPLIER, name: '   ' })).toBeNull();
    expect(
      spec('create_supplier').payload({ supplier_id: SUPPLIER, name: 'مورد', phone: 'abc' }),
    ).toBeNull();
    expect(spec('create_supplier').payload({ supplier_id: 'not-uuid', name: 'مورد' })).toBeNull();
  });

  it('شراء: مفتاح الدفعة إلزامي لو فيه مدفوع', () => {
    const base = {
      purchase_id: PURCHASE,
      supplier_id: SUPPLIER,
      business_date: '2026-12-24',
      total: 171900,
      paid: 71900,
    };
    expect(spec('record_purchase').payload(base)).toBeNull();
    expect(spec('record_purchase').payload({ ...base, payment_id: PAYMENT })).not.toBeNull();
    // بدون مدفوع: مفيش دفعة، والمفتاح بيتبعت null.
    const noPaid = spec('record_purchase').payload({ ...base, paid: 0 });
    expect(noPaid).toMatchObject({ paid: 0, payment_id: null });
  });

  it('شراء: إجمالي صفر أو تاريخ غلط = مرفوض', () => {
    const base = {
      purchase_id: PURCHASE,
      supplier_id: SUPPLIER,
      business_date: '2026-12-24',
      paid: 0,
    };
    expect(spec('record_purchase').payload({ ...base, total: 0 })).toBeNull();
    expect(
      spec('record_purchase').payload({ ...base, total: 100, business_date: '2026-02-30' }),
    ).toBeNull();
  });

  it('إلغاء شراء: لازم settle صريح', () => {
    expect(spec('void_purchase').payload({ purchase_id: PURCHASE, base_rev: 0 })).toBeNull();
    expect(
      spec('void_purchase').payload({ purchase_id: PURCHASE, base_rev: 0, settle: 'refund' }),
    ).toMatchObject({ settle: 'refund', refund_amount: null, reason: null });
  });

  it('تعديل شراء: كل المفاتيح بتتبعت وnull = سيب القيمة', () => {
    const payload = spec('edit_purchase').payload({ purchase_id: PURCHASE, base_rev: 3 });
    expect(Object.keys(payload ?? {}).sort()).toEqual(
      [
        'base_rev',
        'heads',
        'net_grams',
        'price_per_kg',
        'purchase_id',
        'reason',
        'refund_amount',
        'settle',
        'supplier_id',
        'total',
      ].sort(),
    );
    expect(payload).toMatchObject({ total: null, supplier_id: null, settle: null });
  });

  it('دفعة: المبلغ لازم أكبر من صفر', () => {
    const base = {
      payment_id: PAYMENT,
      supplier_id: SUPPLIER,
      business_date: '2026-12-24',
      purchase_id: null,
      note: null,
    };
    expect(spec('record_supplier_payment').payload({ ...base, amount: 0 })).toBeNull();
    expect(spec('record_supplier_payment').payload({ ...base, amount: 50000 })).not.toBeNull();
  });

  it('تعديل دين: السبب إلزامي والمبلغ مش صفر', () => {
    const base = {
      supplier_id: SUPPLIER,
      business_date: '2026-12-24',
      reason: 'تسوية',
    };
    expect(spec('adjust_supplier_debt').payload({ ...base, amount: 0 })).toBeNull();
    expect(spec('adjust_supplier_debt').payload({ ...base, amount: 100, reason: ' ' })).toBeNull();
    expect(spec('adjust_supplier_debt').payload({ ...base, amount: -100 })).not.toBeNull();
  });

  it('الرصيد الافتتاحي: صفر مرفوض وentry_id إلزامي', () => {
    const base = {
      entry_id: '44444444-4444-4444-8444-444444444444',
      supplier_id: SUPPLIER,
      business_date: '2026-12-24',
      note: null,
    };
    expect(spec('record_supplier_opening_balance').payload({ ...base, amount: 0 })).toBeNull();
    expect(
      spec('record_supplier_opening_balance').payload({ ...base, amount: 100000 }),
    ).not.toBeNull();
  });

  it('مصروف: الفئة والمبلغ والتاريخ', () => {
    const base = {
      expense_id: '55555555-5555-4555-8555-555555555555',
      category_id: CATEGORY,
      amount: 30000,
      business_date: '2026-12-24',
      note: null,
    };
    expect(spec('record_expense').payload({ ...base, category_id: null })).toBeNull();
    expect(spec('record_expense').payload({ ...base, amount: 0 })).toBeNull();
    expect(spec('record_expense').payload(base)).not.toBeNull();
  });

  it('فئة مصروف: الاسم مطلوب ومقصّر', () => {
    expect(
      spec('create_expense_category').payload({ category_id: CATEGORY, name: ' كهرباء ' }),
    ).toEqual({ category_id: CATEGORY, name: 'كهرباء' });
    expect(spec('create_expense_category').payload({ category_id: CATEGORY, name: '' })).toBeNull();
  });

  it('هالك: الكمية والوحدة', () => {
    const base = { waste_id: WASTE, product_id: PRODUCT, qty: 1000, unit: 'kg', note: null };
    expect(spec('record_waste').payload(base)).not.toBeNull();
    expect(spec('record_waste').payload({ ...base, qty: 0 })).toBeNull();
    expect(spec('record_waste').payload({ ...base, unit: 'box' })).toBeNull();
  });

  it('تصحيح هالك: مرجع الأصل إلزامي', () => {
    const base = {
      waste_id: '77777777-7777-4777-8777-777777777778',
      correction_of: WASTE,
      base_rev: 0,
      qty: 500,
      unit: 'kg',
      note: null,
    };
    expect(spec('correct_waste').payload(base)).not.toBeNull();
    expect(spec('correct_waste').payload({ ...base, correction_of: null })).toBeNull();
  });
});
