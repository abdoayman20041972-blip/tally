/**
 * بيانات وهمية لمعرض المرحلة 5 البصري (بند 6 و7) — كشف حساب مورد فيه شراء
 * ودفعة وإلغاء، وشاشة مصروفات. الشكل من مكوّنات التطبيق نفسها، والأرقام من
 * مجموعة القبول في الخطة (1719 / 719 / 1000) عشان اللقطة تطابق الاختبار.
 */
import type { LedgerRow, PaymentRow, PurchaseRow } from '../domain/suppliers';

const SUPPLIER_ID = 'a1000000-0000-4000-8000-000000000001';

export const demoLedger: LedgerRow[] = [
  {
    id: 'l1',
    amount: 171900,
    reason: 'purchase',
    reasonText: null,
    refId: 'p1',
    businessDate: '2026-12-20',
    note: null,
  },
  {
    id: 'l2',
    amount: -71900,
    reason: 'payment',
    reasonText: null,
    refId: 'y1',
    businessDate: '2026-12-21',
    note: null,
  },
  {
    id: 'l3',
    amount: 50000,
    reason: 'purchase',
    reasonText: null,
    refId: 'p2',
    businessDate: '2026-12-22',
    note: null,
  },
];

export const demoPurchases: PurchaseRow[] = [
  {
    id: 'p1',
    supplierId: SUPPLIER_ID,
    supplierName: 'الجزار',
    businessDate: '2026-12-20',
    heads: 12,
    netGrams: 143000,
    pricePerKg: 12020,
    total: 171900,
    paid: 71900,
    status: 'final',
    rev: 0,
    note: null,
  },
  {
    id: 'p2',
    supplierId: SUPPLIER_ID,
    supplierName: 'الجزار',
    businessDate: '2026-12-22',
    heads: 4,
    netGrams: 41000,
    pricePerKg: 12200,
    total: 50000,
    paid: 0,
    status: 'void',
    rev: 1,
    note: 'اتلغى بعد مراجعة الفاتورة',
  },
];

export const demoPayments: PaymentRow[] = [
  {
    id: 'y1',
    supplierId: SUPPLIER_ID,
    purchaseId: 'p1',
    kind: 'payment',
    direction: 'out',
    amount: 71900,
    businessDate: '2026-12-21',
    note: null,
    rev: 0,
  },
];

export const demoExpenses = [
  { id: 'e1', categoryName: 'كهرباء', businessDate: '2026-12-05', amount: 45000, status: 'final' },
  { id: 'e2', categoryName: 'إيجار', businessDate: '2026-12-01', amount: 350000, status: 'final' },
  { id: 'e3', categoryName: 'نقل', businessDate: '2026-12-09', amount: 12000, status: 'void' },
] as const;
