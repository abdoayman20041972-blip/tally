/**
 * تسميات رقم الفاتورة في شريط الشرائح ومؤشر الفاتورة الحالية.
 *
 * الرقم الكامل `{جهاز}-{YYMMDD}-{تسلسل}`، والتسلسل يومي لكل جهاز — فالتاريخ
 * لازم يبان لو الفاتورة مش من النهاردة، وإلا فاتورتين من يومين مختلفين
 * بيبانوا نفس الرقم (عيب شافه المستخدم، 1 يناير 2027).
 */

/** «0002» من رقم الفاتورة الكامل. */
export function receiptSeq(receiptNo: string): string {
  return receiptNo.split('-').slice(-1)[0] ?? '';
}

/** «31/12» من تاريخ الفتح `YYYY-MM-DD`. */
export function receiptDay(openedDate: string | null): string {
  if (!openedDate) return '';
  const [, month = '', day = ''] = openedDate.split('-');
  return `${day}/${month}`;
}
