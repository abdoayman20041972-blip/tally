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
  setProductActive,
  updateProduct,
  type PendingProduct,
  type ProductRow,
} from '../../data/repos/products';
import type { ProductUnit } from '../../domain/products';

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
}

/** النسخة الحقيقية: القاعدة المحلية + بوابة الكتابة. */
export const productsSource: ProductsSource = {
  list: listProducts,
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
};
