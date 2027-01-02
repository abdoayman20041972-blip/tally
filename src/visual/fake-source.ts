/**
 * بيانات وهمية لمعرض الشاشات (visual.html) — مش جزء من التطبيق المنشور.
 *
 * الغرض: عرض شاشتي الأصناف والأسعار على 390px و1280px في الثيمين، ومعاها
 * حالة «مستني الرفع» وحالة فشل الدفعة، من غير سيرفر ولا قاعدة ولا جلسة.
 * الأسماء هنا بيانات عرض، مش نصوص واجهة (النصوص كلها من i18n/ar.ts).
 */
import type { PendingProduct, ProductRow } from '../data/repos/products';
import type { ProductsSource } from '../features/products/products-source';
import type { PricesSource } from '../features/prices/prices-source';

export const demoProducts: ProductRow[] = [
  { id: 'p1', name: 'فراخ بلدي', unit: 'kg', price: 13000, sort: 10, active: true },
  { id: 'p2', name: 'لحمة بتلو', unit: 'kg', price: 45000, sort: 20, active: true },
  { id: 'p3', name: 'بط', unit: 'kg', price: 16000, sort: 30, active: true },
  { id: 'p4', name: 'راس ضاني', unit: 'head', price: 180000, sort: 40, active: true },
  { id: 'p5', name: 'كفتة', unit: 'kg', price: 32000, sort: 50, active: true },
  { id: 'p6', name: 'كبد وقوانص', unit: 'kg', price: 9000, sort: 60, active: false },
];

const pending: PendingProduct[] = [{ opId: 'op-demo-1', name: 'سجق بلدي', unit: 'kg' }];

export interface DemoOptions {
  /** شاشة الأسعار: الحفظ بيرفض زي دفعة اتقفلت (price_conflict). */
  failSave?: boolean;
}

export function demoProductsSource(_options: DemoOptions = {}): ProductsSource {
  let rows = demoProducts.map((row) => ({ ...row }));
  return {
    async list() {
      return rows.map((row) => ({ ...row }));
    },
    async pendingCreates() {
      return pending;
    },
    async lockedIds() {
      return [];
    },
    async create() {
      /* في المعرض مفيش كتابة: الكارت بيتعرض من `pendingCreates` */
    },
    async update() {
      /* نفس السبب */
    },
    async setActive(productId, active) {
      rows = rows.map((row) => (row.id === productId ? { ...row, active } : row));
    },
    async reorder(items) {
      const order = new Map(items.map((item) => [item.product_id, item.sort]));
      rows = rows.map((row) => ({ ...row, sort: order.get(row.id) ?? row.sort }));
    },
    async savePrice(items) {
      // في المعرض السعر بيتغيّر على الصفوف الوهمية بس، عشان الصف يبان بسعره
      // الجديد بعد الحفظ من غير سيرفر.
      const prices = new Map(items.map((item) => [item.product_id, item.price]));
      rows = rows.map((row) => ({ ...row, price: prices.get(row.id) ?? row.price }));
    },
  };
}

export function demoPricesSource(options: DemoOptions = {}): PricesSource {
  const rows = demoProducts.filter((row) => row.active).map((row) => ({ ...row }));
  return {
    async list() {
      return rows.map((row) => ({ ...row }));
    },
    async lockedIds() {
      return [];
    },
    async save() {
      if (options.failSave) throw new Error('price_conflict');
    },
  };
}
