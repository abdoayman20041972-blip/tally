/**
 * حساب فلوس الموردين (المرحلة 5، بند 3).
 *
 * القاعدة الواحدة اللي بتحكم كل حاجة هنا (القسم 1 من الخطة):
 * **الدفتر هو مصدر الدين، والدفعات هي مصدر النقد، وكل صف نقد ليه قيد مقابل.**
 *   - المستحق = Σ `supplier_ledger.amount` (موجب = علينا، سالب = لينا عنده).
 *   - صافي المدفوع = Σ(out) − Σ(in).
 * مفيش عمود رصيد على السيرفر بيتكتب، فالحساب هنا في القراءة — زي رصيد العميل.
 */

export interface SupplierRow {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
  active: boolean;
  rev: number;
  /** Σ الدفتر: موجب = علينا، سالب = لينا عنده. */
  balance: number;
  /** صافي اللي اتدفع فعلًا (نقد خرج − نقد رجع). */
  paidNet: number;
  lastActivity: string | null;
}

export interface PurchaseRow {
  id: string;
  supplierId: string | null;
  supplierName: string | null;
  businessDate: string;
  heads: number;
  netGrams: number;
  pricePerKg: number;
  total: number;
  paid: number;
  status: 'final' | 'void';
  rev: number;
  note: string | null;
}

export interface PaymentRow {
  id: string;
  supplierId: string;
  purchaseId: string | null;
  kind: 'payment' | 'refund' | 'purchase_refund' | 'supplier_refund';
  direction: 'out' | 'in';
  amount: number;
  businessDate: string;
  note: string | null;
  rev: number;
  /** كاتب الصف — الكاشير بيعدّل/يلغي اللي هو كتبه بس. */
  createdBy: string | null;
  /** اتكتب له قيد مقابل خلاص (إلغاء أو تعديل) — الأزرار بتختفي. */
  reversed: boolean;
}

/**
 * هل الصف ده قابل للتعديل/الإلغاء من الشاشة؟ نفس شروط السيرفر (0059):
 * دفعة أصلية (`out`)، مش ملغية، والمالك أو كاتبها.
 */
export function canReversePayment(
  row: PaymentRow,
  userId: string | null,
  isOwner: boolean,
): boolean {
  if (row.direction !== 'out' || row.reversed) return false;
  return isOwner || (userId !== null && row.createdBy === userId);
}

export interface LedgerRow {
  id: string;
  amount: number;
  reason: string;
  reasonText: string | null;
  refId: string | null;
  businessDate: string;
  note: string | null;
}

/** المستحق: مجموع الدفتر. الإشارة هي المعنى — مفيش `abs` هنا. */
export function supplierBalance(ledger: { amount: number }[]): number {
  return ledger.reduce((sum, row) => sum + row.amount, 0);
}

/** صافي المدفوع: اللي خرج ناقص اللي رجع. */
export function paidNet(payments: { direction: 'out' | 'in'; amount: number }[]): number {
  return payments.reduce(
    (sum, row) => sum + (row.direction === 'out' ? row.amount : -row.amount),
    0,
  );
}

/** صافي الهالك: الهالك الأصلي ناقص التصحيحات. مفيش فلوس في الحساب ده. */
export function wasteNet(rows: { kind: 'waste' | 'correction'; qty: number }[]): number {
  return rows.reduce((sum, row) => sum + (row.kind === 'waste' ? row.qty : -row.qty), 0);
}

/** إجمالي الشراء من الرؤوس/الوزن/سعر الكيلو (تقريب واحد، مش لكل سطر). */
export function purchaseTotal(netGrams: number, pricePerKg: number): number {
  return Math.round((netGrams * pricePerKg) / 1000);
}

export type SupplierSort = 'balance' | 'name';

export function sortSuppliers(rows: SupplierRow[], mode: SupplierSort): SupplierRow[] {
  const copy = [...rows];
  if (mode === 'name') return copy.sort((a, b) => a.name.localeCompare(b.name, 'ar'));
  // الأكبر مستحقًا الأول، وبعده اللي ليهم عندنا (رصيد سالب)، وبعدهم المسددين.
  return copy.sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name, 'ar'));
}

/** حالة الرصيد كنص للعرض: علينا / لينا عنده / مسدد. */
export function balanceState(balance: number): 'due' | 'credit' | 'settled' {
  if (balance > 0) return 'due';
  if (balance < 0) return 'credit';
  return 'settled';
}

/** تصفية كشف الحساب بالتاريخ (من/إلى) — الشاشة بتستعملها للفلتر. */
export function withinDates<T extends { businessDate: string }>(
  rows: T[],
  from: string | null,
  to: string | null,
): T[] {
  return rows.filter((row) => {
    if (from && row.businessDate < from) return false;
    if (to && row.businessDate > to) return false;
    return true;
  });
}
