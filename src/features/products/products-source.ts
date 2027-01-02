/**
 * مصدر بيانات شاشة الأصناف (بند 6).
 *
 * الشاشة بتتعامل مع الواجهة دي بدل ما تنادي القاعدة بنفسها، وده اللي بيخليها:
 * - تتختبر وتتعرض في معرض الشكل ببيانات وهمية من غير سيرفر،
 * - وما تعرفش حاجة عن SQL ولا عن الطابور (قاعدة 4.3).
 */
import {
  createProduct,
  listLockedProductIds,
  listPendingProductCreates,
  listProducts,
  reorderProducts,
  savePrices,
  setProductActive,
  updateProduct,
  type PendingProduct,
  type ProductRow,
} from '../../data/repos/products';
import type { ProductUnit } from '../../domain/products';
import { currentShopId } from '../../data/repos/op-log';

export interface ProductCreateInput {
  name: string;
  unit: ProductUnit;
  /** اختياري — السعر ليه شاشة لوحده. */
  price?: number;
  sort: number;
}

export interface ProductUpdateInput {
  productId: string;
  name: string;
  unit: ProductUnit;
}

export interface ProductsSource {
  list(): Promise<ProductRow[]>;
  pendingCreates(): Promise<PendingProduct[]>;
  lockedIds(): Promise<string[]>;
  create(input: ProductCreateInput): Promise<void>;
  update(input: ProductUpdateInput): Promise<void>;
  setActive(productId: string, active: boolean): Promise<void>;
  reorder(items: { product_id: string; sort: number }[]): Promise<void>;
  /** سعر صنف واحد (2 يناير 2027): نفس عملية `set_prices` بتاعة شاشة الأسعار. */
  savePrice(items: { product_id: string; price: number; base_price: number }[]): Promise<void>;
}

/** النسخة الحقيقية: القاعدة المحلية + بوابة الكتابة. */
export const productsSource: ProductsSource = {
  async list() {
    const shopId = await currentShopId();
    return shopId ? listProducts(shopId) : [];
  },
  pendingCreates: listPendingProductCreates,
  lockedIds: listLockedProductIds,
  async create(input) {
    await createProduct(input);
  },
  async update(input) {
    await updateProduct(input);
  },
  setActive: setProductActive,
  reorder: reorderProducts,
  savePrice: savePrices,
};
