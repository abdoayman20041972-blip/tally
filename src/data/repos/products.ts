/**
 * أصناف وأسعار اليوم — القراءة من القاعدة المحلية والكتابة من البوابة (بند 6 و7).
 *
 * مفيش SQL في الشاشات (قاعدة 4.3)، ومفيش كتابة مباشرة على جدول متزامن:
 * كل تعديل عملية واحدة (`create_product`، `update_product`، `set_product_active`،
 * `reorder_products`، `set_prices`) بتتكتب في `pending_ops` وتترفع كـ
 * `apply_operation` واحد. الشاشة بتقرا النتيجة من القاعدة بعد كده.
 */
import { getDb } from '../db';
import { submitOp } from '../write-gate';
import { listOpsByKind, listReviewTargets } from './pending-ops';
import type { ProductUnit } from '../../domain/products';

export interface ProductRow {
  id: string;
  name: string;
  unit: string;
  /** القروش (integer) — صفر = صنف لسه من غير سعر. */
  price: number;
  sort: number;
  active: boolean;
}

interface RawProduct {
  id: string;
  name: string | null;
  unit: string | null;
  price: number | null;
  sort: number | null;
  active: number | boolean | null;
}

/** أقل واجهة قراءة محتاجينها (بتخلي الشاشة تتختبر من غير قاعدة حقيقية). */
export interface ProductReadDb {
  getAll<T>(sql: string, params: unknown[]): Promise<T[]>;
}

/**
 * كل أصناف المحل (الشغالة والموقوفة) بترتيب العرض.
 *
 * الفلتر بالمحل مش زيادة: القاعدة المحلية ممكن يكون فيها صفوف محل تاني (حساب
 * ليه عضوية في أكتر من محل، أو صفوف سابقة على نفس الجهاز). من غير الفلتر
 * الشاشة بتعرض أصناف محل مش بتاعها، وأي تعديل عليها بيرجع مرفوض من السيرفر
 * برسالة مش مفهومة — نفس السبب اللي مكتوب في `listCustomers`.
 */
export async function listProducts(shopId: string, db?: ProductReadDb): Promise<ProductRow[]> {
  const read = db ?? (getDb() as unknown as ProductReadDb);
  const rows = await read.getAll<RawProduct>(
    'SELECT id, name, unit, price, sort, active FROM products WHERE shop_id = ? ORDER BY sort, name',
    [shopId],
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name ?? '',
    unit: row.unit ?? 'kg',
    price: row.price ?? 0,
    sort: row.sort ?? 0,
    active: Boolean(row.active),
  }));
}

/** صنف جديد لسه ما وصلش من السيرفر: كارت «مستني الرفع» في شاشة الأصناف. */
export interface PendingProduct {
  opId: string;
  name: string;
  unit: string;
}

/**
 * الإنشاء مالوش صف محلي (السيرفر بيولّد `id`)، فالشاشة بتعرض الاسم من الحمولة
 * لحد ما الصف ينزل بالمزامنة — وإلا المستخدم يفتكر إن الإضافة ضاعت.
 */
export async function listPendingProductCreates(): Promise<PendingProduct[]> {
  const ops = await listOpsByKind('create_product');
  return ops.map((op) => ({
    opId: op.opId,
    name: typeof op.payload.name === 'string' ? op.payload.name : '',
    unit: typeof op.payload.unit === 'string' ? op.payload.unit : 'kg',
  }));
}

/** أصناف مستنية موافقة المالك (تعارض سعر أو صلاحية اتقفلت أوفلاين) — الحقل مقفول. */
export async function listLockedProductIds(): Promise<string[]> {
  return listReviewTargets('products');
}

export interface CreateProductInput {
  name: string;
  unit: ProductUnit;
  /** اختياري: السعر بيتحدد من شاشة الأسعار كمان. */
  price?: number;
  sort: number;
}

export async function createProduct(input: CreateProductInput): Promise<string> {
  const values: Record<string, unknown> = { name: input.name, unit: input.unit, sort: input.sort };
  if (typeof input.price === 'number') values.price = input.price;
  const { opId } = await submitOp('create_product', values);
  return opId;
}

export interface UpdateProductInput {
  productId: string;
  name?: string;
  unit?: ProductUnit;
}

/** تعديل الاسم/الوحدة. السعر مالوش هنا: ليه نوع لوحده (`set_prices`). */
export async function updateProduct(input: UpdateProductInput): Promise<void> {
  const values: Record<string, unknown> = { product_id: input.productId };
  if (typeof input.name === 'string') values.name = input.name;
  if (typeof input.unit === 'string') values.unit = input.unit;
  await submitOp('update_product', values);
}

/** الإيقاف مش الحذف: الصف وتاريخه بيفضلوا، والصنف بيختفي من الأسعار والبيع. */
export async function setProductActive(productId: string, active: boolean): Promise<void> {
  await submitOp('set_product_active', { product_id: productId, active });
}

/** الترتيب بأسهم فوق/تحت: عملية واحدة بالترتيب النهائي كله. */
export async function reorderProducts(
  items: { product_id: string; sort: number }[],
): Promise<void> {
  await submitOp('reorder_products', { items });
}

/** دفعة أسعار اليوم: عملية واحدة، والدفعة كلها بتنجح أو ترجع كلها. */
export async function savePrices(
  items: { product_id: string; price: number; base_price: number }[],
): Promise<void> {
  await submitOp('set_prices', { items });
}
