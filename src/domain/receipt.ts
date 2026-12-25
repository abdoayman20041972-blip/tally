/**
 * أرقام الفواتير (المرحلة 3، بند 7).
 *
 * الشكل الملزم: `{كود الجهاز}-{YYMMDD من تاريخ الفتح}-{تسلسل 4}`، والسيرفر
 * بيفحصه بـ`^[A-Z][1-9][0-9]{0,2}-\d{6}-\d{4}$` (0048). التسلسل يومي ولكل
 * جهاز: المفتاح (كود الجهاز، تاريخ الفتح) — مش الجهاز لوحده.
 */

export interface ReceiptParts {
  code: string;
  openedDate: string;
  seq: number;
}

const SHAPE = /^([A-Z][1-9][0-9]{0,2})-(\d{2})(\d{2})(\d{2})-(\d{4})$/;

/** تاريخ ISO (`YYYY-MM-DD`) ← `YYMMDD`. */
export function receiptDate(openedDate: string): string {
  const [year = '', month = '', day = ''] = openedDate.split('-');
  return `${year.slice(2)}${month}${day}`;
}

/** رقم الفاتورة الكامل. `openedDate` لازم تكون `YYYY-MM-DD`. */
export function receiptNo(code: string, openedDate: string, seq: number): string {
  return `${code}-${receiptDate(openedDate)}-${String(seq).padStart(4, '0')}`;
}

/** الرقم التالي: أكبر تسلسل معروف + 1 (والاستعادة من صفر لو مفيش). */
export function nextSeq(maxSeq: number | null | undefined): number {
  const max = typeof maxSeq === 'number' && Number.isFinite(maxSeq) ? maxSeq : 0;
  return Math.max(0, Math.trunc(max)) + 1;
}

/** تفكيك رقم فاتورة — بيرجع null لو الشكل غلط. */
export function parseReceiptNo(value: string): ReceiptParts | null {
  const match = SHAPE.exec(value.trim());
  if (!match) return null;
  const [, code = '', yy = '', mm = '', dd = '', seq = ''] = match;
  return { code, openedDate: `20${yy}-${mm}-${dd}`, seq: Number(seq) };
}

/** الشكل اللي السيرفر بيقبله (بيتستخدم في اختبار العقد). */
export const RECEIPT_SHAPE = /^[A-Z][1-9][0-9]{0,2}-\d{6}-\d{4}$/;
