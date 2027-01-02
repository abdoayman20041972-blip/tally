/**
 * مصدر بيع وهمي للمعرض البصري (بند 6 من المرحلة 3) — مش جزء من التطبيق.
 *
 * بيرندر `SaleScreen` بمكوّناته الحقيقية على 390px و1280px، ومعاه حالة قفل
 * المراجعة (ع-6) عشان الشريط السفلي يبان مقفول زي ما بيحصل فعلاً.
 */
import type { SaleLineRow, SaleRow } from '../data/repos/sales';
import type { CustomerRow } from '../domain/customers';
import type { SaleSource } from '../features/sale/sale-source';
import { demoProducts } from './fake-source';

const SALE_ID = 's-demo-1';

const demoLines: SaleLineRow[] = [
  {
    id: 'l1',
    sale_id: SALE_ID,
    product_id: 'p1',
    name_snapshot: 'فراخ بلدي',
    unit: 'kg',
    qty: 1500,
    original_price_snapshot: 13000,
    price_snapshot: 13000,
    price_overridden: 0,
    price_drift_minor: 0,
    line_total: 19500,
    removed_at: null,
  },
  {
    id: 'l2',
    sale_id: SALE_ID,
    product_id: 'p2',
    name_snapshot: 'لحمة بتلو',
    unit: 'kg',
    qty: 1000,
    original_price_snapshot: 45000,
    price_snapshot: 42000,
    price_overridden: 1,
    price_drift_minor: -3000,
    line_total: 42000,
    removed_at: null,
  },
];

const demoSale: SaleRow = {
  id: SALE_ID,
  receipt_no: 'G1-261225-0001',
  day_seq: 1,
  opened_date: '2026-12-25',
  business_date: null,
  status: 'open',
  customer_id: 'c-demo-1',
  owner_device_code: 'G1',
  opened_at: '2026-12-25T09:10:00+02:00',
  finalized_at: null,
  total: 61500,
  paid_cash: 0,
  on_credit: 0,
  over_limit: 0,
  rev: 3,
  note: 'توصيل للمحل',
  taken_over_by: null,
  taken_over_at: null,
  created_by: 'u-demo-1',
};

const demoCustomers: CustomerRow[] = [
  {
    id: 'c-demo-1',
    name: 'أ. محمود',
    phone: null,
    note: null,
    creditLimit: 500000,
    active: true,
    balance: 42000,
  },
  {
    id: 'c-demo-2',
    name: 'مطعم النور',
    phone: null,
    note: null,
    creditLimit: null,
    active: true,
    balance: 0,
  },
];

export interface DemoSaleOptions {
  /** قفل المراجعة: العملية مستنية قرار المالك (ع-6). */
  underReview?: boolean;
  /** أصناف بسعر صفر — الحالة اللي وقفت البيع عند المستخدم (1 يناير 2027). */
  zeroPrices?: boolean;
}

export function demoSaleSource(options: DemoSaleOptions = {}): SaleSource {
  const sale = { ...demoSale };
  const lines = demoLines.map((line) => ({ ...line }));
  const noop = async (): Promise<void> => undefined;

  return {
    async listProducts() {
      return demoProducts
        .filter((row) => row.active)
        .map((row) => ({ ...row, price: options.zeroPrices ? 0 : row.price }));
    },
    async savePrice() {
      /* المعرض بياخد نفس مسار الحفظ من غير كتابة: السعر بيتحدّث في الشاشة. */
    },
    async listOpen() {
      return [{ ...sale }];
    },
    async listUnderReview() {
      return options.underReview ? [SALE_ID] : [];
    },
    async create() {
      return { saleId: SALE_ID, receiptNo: sale.receipt_no };
    },
    async get() {
      return { ...sale };
    },
    async lines() {
      return lines.map((line) => ({ ...line }));
    },
    addLine: noop,
    addFreeLine: noop,
    async freeItemNames() {
      return [];
    },
    updateLine: noop,
    setCustomer: noop,
    setNote: noop,
    voidSale: noop,
    takeOver: noop,
    async finalize() {
      return { total: sale.total };
    },
    async customers() {
      return demoCustomers.map((row) => ({ ...row }));
    },
    async pendingCustomers() {
      return [];
    },
    async createCustomer() {
      return 'op-demo-customer';
    },
    async balance() {
      return 42000;
    },
    collect: noop,
    adjust: noop,
    voidCollection: noop,
  };
}
