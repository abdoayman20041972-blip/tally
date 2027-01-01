/**
 * عرض رقم الفاتورة بالعربي (1 يناير 2027).
 *
 * الرقم المخزّن `{كود الجهاز}-{YYMMDD}-{تسلسل 4}` ما بيتغيّرش، والتسلسل اليومي
 * زي ما هو. اللي بيتغيّر العرض بس: تاريخ الفتح مقروء (اليوم/الشهر/السنة) ورقم
 * الفاتورة في اليوم — عشان الكاشير والعميل يقرّوا «فاتورة 1 · الخميس 1 يناير 2027»
 * بدل `P56-270101-0001`.
 */
import { parseReceiptNo } from './receipt';

/** أرقام لاتينية مقصودة: الشكل المتفق عليه «1 يناير 2027» مش الأرقام الهندية. */
const ARABIC_DATE = new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** «الخميس 1 يناير 2027» من تاريخ الفتح `YYYY-MM-DD` (فاضي لو التاريخ ناقص). */
export function receiptDateLabel(openedDate: string | null | undefined): string {
  if (!openedDate) return '';
  const date = new Date(`${openedDate}T12:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  return ARABIC_DATE.format(date).replace('، ', ' ');
}

/** رقم الفاتورة في اليوم من غير أصفار على الشمال: «0001» ← «1». */
export function receiptDayNumber(daySeq: number | null | undefined, receiptNo: string): string {
  const seq = typeof daySeq === 'number' && daySeq > 0 ? daySeq : parseReceiptNo(receiptNo)?.seq;
  return seq ? String(seq) : '';
}
