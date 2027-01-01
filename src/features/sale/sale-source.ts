/**
 * مصدر بيانات شاشة البيع (المرحلة 3، بند 5).
 *
 * الشاشة بتشوف الواجهة دي بس — زي `products-source.ts` و`prices-source.ts` في
 * المرحلة 2 — فالقراءة من القاعدة المحلية والكتابة من البوابة بيتحولوا في مكان
 * واحد، ومعرض `visual.html` بياخد نسخة ثابتة منها.
 */
import { currentShopId } from '../../data/repos/op-log';
import { currentUserId } from '../../data/repos/identity';
import { listProducts, savePrices, type ProductRow } from '../../data/repos/products';
import { balance as ledgerBalance } from '../../data/repos/customer-ledger';
import {
  getSale,
  listFreeItemNames,
  listLines,
  listOpenSales,
  listSalesUnderReview,
  type SaleLineRow,
  type SaleRow,
} from '../../data/repos/sales';
import {
  createCustomer,
  listCustomers,
  listPendingCustomerCreates,
  type PendingCustomer,
} from '../../data/repos/customers';
import type { CustomerRow } from '../../domain/customers';
import {
  addFreeLine,
  addLine,
  finalizeSale,
  openNewSale,
  setSaleCustomer,
  setSaleNote,
  takeOverSale,
  updateLine,
  voidOpenSale,
} from '../../app/sale-ops';
import { adjustBalance, collectDebt, voidCollection } from '../../app/collect-ops';
import { FREE_NAME_SUGGESTIONS } from '../../domain/sale';

export interface SaleSource {
  listProducts(): Promise<ProductRow[]>;
  listOpen(): Promise<SaleRow[]>;
  listUnderReview(): Promise<string[]>;
  create(): Promise<{ saleId: string; receiptNo: string }>;
  get(saleId: string): Promise<SaleRow | null>;
  lines(saleId: string): Promise<SaleLineRow[]>;
  addLine(input: Parameters<typeof addLine>[0]): Promise<void>;
  /** سطر حرّ (0094): اسم من الكاشير بدل صنف مسجّل. */
  addFreeLine(input: Parameters<typeof addFreeLine>[0]): Promise<void>;
  /** آخر أسماء الأسطر الحرّة في المحل (اقتراحات الورقة). */
  freeItemNames(): Promise<string[]>;
  updateLine(input: Parameters<typeof updateLine>[0]): Promise<void>;
  setCustomer(input: Parameters<typeof setSaleCustomer>[0]): Promise<void>;
  setNote(input: Parameters<typeof setSaleNote>[0]): Promise<void>;
  voidSale(input: Parameters<typeof voidOpenSale>[0]): Promise<void>;
  takeOver(input: Parameters<typeof takeOverSale>[0]): Promise<void>;
  finalize(input: Parameters<typeof finalizeSale>[0]): Promise<{ total: number }>;
  customers(): Promise<CustomerRow[]>;
  /** عملاء اتسجلوا على الجهاز ولسه ما اترفعوش (إنشاء العميل مالوش صف محلي). */
  pendingCustomers(): Promise<PendingCustomer[]>;
  /** عميل سريع من شاشة البيع: بيتسجل على السيرفر الأول. */
  createCustomer(input: { name: string; phone: string | null }): Promise<string>;
  balance(customerId: string): Promise<number>;
  collect(input: Parameters<typeof collectDebt>[0]): Promise<void>;
  adjust(input: Parameters<typeof adjustBalance>[0]): Promise<void>;
  voidCollection(input: Parameters<typeof voidCollection>[0]): Promise<void>;
  /** تعديل سعر الصنف في الكتالوج (عملية `set_prices` الموجودة، مش عملية جديدة). */
  setPrice(input: { productId: string; price: number; basePrice: number }): Promise<void>;
}

export const saleSource: SaleSource = {
  async listProducts() {
    const shopId = await currentShopId();
    if (!shopId) return [];
    const rows = await listProducts(shopId);
    return rows.filter((row) => row.active);
  },
  async listOpen() {
    const [shopId, userId] = await Promise.all([currentShopId(), currentUserId()]);
    if (!shopId || !userId) return [];
    return listOpenSales(shopId, userId);
  },
  async listUnderReview() {
    const shopId = await currentShopId();
    if (!shopId) return [];
    return listSalesUnderReview(shopId);
  },
  create: openNewSale,
  get: getSale,
  lines: listLines,
  addLine,
  addFreeLine,
  async freeItemNames() {
    const shopId = await currentShopId();
    if (!shopId) return [];
    return listFreeItemNames(shopId, FREE_NAME_SUGGESTIONS);
  },
  updateLine,
  setCustomer: setSaleCustomer,
  setNote: setSaleNote,
  voidSale: voidOpenSale,
  takeOver: takeOverSale,
  finalize: finalizeSale,
  async customers() {
    const shopId = await currentShopId();
    if (!shopId) return [];
    return listCustomers(shopId);
  },
  pendingCustomers: listPendingCustomerCreates,
  createCustomer: (input) => createCustomer(input),
  balance: ledgerBalance,
  collect: collectDebt,
  adjust: adjustBalance,
  voidCollection,
  setPrice: (input) =>
    savePrices([{ product_id: input.productId, price: input.price, base_price: input.basePrice }]),
};
