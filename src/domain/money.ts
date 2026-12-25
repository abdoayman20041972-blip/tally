/**
 * عرض المبالغ والأوزان (خطة 4.3 و10.3).
 *
 * القاعدة الملزمة: الفلوس بالقروش (integer) والوزن بالجرام (integer)،
 * والأرقام إنجليزية بفاصلة آلاف، وممنوع `toFixed` (خطة 4.3).
 * الإجماليات بتظهر من غير كسور، والسعر بيظهر بالقروش لما يبقى فيه كسر.
 */

/** فاصلة آلاف: 1250 ← "1,250". */
function group(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** قروش ← جنيه: 125000 ← "1,250" و9550 ← "95.50". */
export function formatMoney(piastres: number): string {
  const value = Math.trunc(Number.isFinite(piastres) ? piastres : 0);
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const pounds = Math.trunc(abs / 100);
  const cents = abs % 100;
  const whole = group(String(pounds));
  if (cents === 0) return `${sign}${whole}`;
  return `${sign}${whole}.${String(cents).padStart(2, '0')}`;
}

/** جرام ← كيلو بتلات كسور: 1250 ← "1.250". */
export function formatWeight(grams: number): string {
  const value = Math.trunc(Number.isFinite(grams) ? grams : 0);
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const kilos = Math.trunc(abs / 1000);
  const rest = abs % 1000;
  return `${sign}${group(String(kilos))}.${String(rest).padStart(3, '0')}`;
}
