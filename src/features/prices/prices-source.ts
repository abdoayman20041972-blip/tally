/**
 * مصدر بيانات شاشة أسعار اليوم (بند 7).
 *
 * نفس فكرة `products-source.ts`: الشاشة بتشوف الواجهة دي بس، فالقراءة من
 * القاعدة والكتابة من البوابة (عملية `set_prices` واحدة) بيتحولوا في مكان واحد.
 */
import {
  listLockedProductIds,
  listProducts,
  savePrices,
  type ProductRow,
} from '../../data/repos/products';

export interface PricesSource {
  /** الأصناف الشغالة بس — الموقوف مش بيتباع. */
  list(): Promise<ProductRow[]>;
  lockedIds(): Promise<string[]>;
  save(items: { product_id: string; price: number; base_price: number }[]): Promise<void>;
}

export const pricesSource: PricesSource = {
  async list() {
    const rows = await listProducts();
    return rows.filter((row) => row.active);
  },
  lockedIds: listLockedProductIds,
  save: savePrices,
};
