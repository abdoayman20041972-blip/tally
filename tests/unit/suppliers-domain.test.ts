import { describe, expect, it } from 'vitest';
import {
  balanceState,
  paidNet,
  purchaseTotal,
  sortSuppliers,
  supplierBalance,
  wasteNet,
  withinDates,
  type SupplierRow,
} from '../../src/domain/suppliers';

/**
 * حساب فلوس المورد (بند 3): القاعدة الواحدة اللي الخطة بتفرضها —
 * المستحق = Σ الدفتر، وصافي المدفوع = Σ(out) − Σ(in) — وحالات القسم 1.
 */
describe('حساب المورد', () => {
  it('المستحق = مجموع الدفتر بإشارته', () => {
    expect(supplierBalance([{ amount: 171900 }, { amount: -71900 }])).toBe(100000);
    expect(supplierBalance([])).toBe(0);
    // سالب = لينا عنده، ومش بيتحوّل لقيمة مطلقة.
    expect(supplierBalance([{ amount: -121900 }])).toBe(-121900);
  });

  it('صافي المدفوع = اللي خرج ناقص اللي رجع', () => {
    expect(
      paidNet([
        { direction: 'out', amount: 71900 },
        { direction: 'out', amount: 50000 },
        { direction: 'in', amount: 121900 },
      ]),
    ).toBe(0);
    expect(paidNet([{ direction: 'out', amount: 50000 }])).toBe(50000);
  });

  it('حالة الشراء 1719 / مدفوع 719 / مستحق 1000', () => {
    const ledger = [{ amount: 171900 }, { amount: -71900 }];
    expect(supplierBalance(ledger)).toBe(100000);
    expect(paidNet([{ direction: 'out', amount: 71900 }])).toBe(71900);
  });

  it('إلغاء الشراء: refund بيرجّع الرصيد صفر، وcredit بيسيبه -1219', () => {
    // شراء 1719، دفعتين 719 + 500، إلغاء بـpurchase_void -1719.
    const afterVoid = [171900, -71900, -50000, -171900].map((amount) => ({ amount }));
    expect(supplierBalance(afterVoid)).toBe(-121900);
    // settle: refund → رجوع نقدي 1219 بيقفل الرصيد.
    expect(supplierBalance([...afterVoid, { amount: 121900 }])).toBe(0);
  });

  it('تعديل الإجمالي لـ2000 بعد شراء 1719 = فرق +281', () => {
    expect(supplierBalance([171900, -71900, 28100].map((amount) => ({ amount })))).toBe(128100);
  });

  it('صافي الهالك = الأصلي ناقص التصحيحات، ومفيش فلوس', () => {
    expect(
      wasteNet([
        { kind: 'waste', qty: 3000 },
        { kind: 'correction', qty: 1000 },
      ]),
    ).toBe(2000);
  });

  it('إجمالي الشراء من الوزن وسعر الكيلو', () => {
    // 15 كجم × 110 جنيه = 1650 جنيه = 165000 قرش.
    expect(purchaseTotal(15000, 11000)).toBe(165000);
    expect(purchaseTotal(0, 11000)).toBe(0);
  });

  it('حالة الرصيد: علينا / لينا / مسدد', () => {
    expect(balanceState(1)).toBe('due');
    expect(balanceState(-1)).toBe('credit');
    expect(balanceState(0)).toBe('settled');
  });

  it('الترتيب: الأكبر مستحقًا الأول، وبعده بالاسم', () => {
    const rows: SupplierRow[] = [
      {
        id: 'a',
        name: 'ب',
        phone: null,
        note: null,
        active: true,
        rev: 0,
        balance: 500,
        paidNet: 0,
        lastActivity: null,
      },
      {
        id: 'b',
        name: 'أ',
        phone: null,
        note: null,
        active: true,
        rev: 0,
        balance: 900,
        paidNet: 0,
        lastActivity: null,
      },
      {
        id: 'c',
        name: 'ج',
        phone: null,
        note: null,
        active: true,
        rev: 0,
        balance: 0,
        paidNet: 0,
        lastActivity: null,
      },
    ];
    expect(sortSuppliers(rows, 'balance').map((row) => row.id)).toEqual(['b', 'a', 'c']);
    expect(sortSuppliers(rows, 'name').map((row) => row.id)).toEqual(['b', 'a', 'c']);
  });

  it('تصفية الكشف بالتاريخ', () => {
    const rows = [
      { businessDate: '2026-12-01' },
      { businessDate: '2026-12-15' },
      { businessDate: '2026-12-31' },
    ];
    expect(withinDates(rows, '2026-12-10', '2026-12-20')).toHaveLength(1);
    expect(withinDates(rows, null, '2026-12-15')).toHaveLength(2);
    expect(withinDates(rows, '2026-12-15', null)).toHaveLength(2);
  });
});
