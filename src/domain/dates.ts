/**
 * التاريخ التجاري (`YYYY-MM-DD` بتوقيت القاهرة).
 *
 * الشكل لوحده مش كفاية: `2026-02-31` بيمر من أي regex وبيوصل لبوابة الكتابة
 * كخطأ عام (مراجعة جيمناي هليوم، عالي-9). الفحص هنا بيتأكد إن اليوم موجود في
 * الشهر فعلًا.
 */
const SHAPE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isBusinessDate(value: string): boolean {
  const match = SHAPE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  // اليوم صفر من الشهر اللي بعده = آخر يوم في الشهر ده.
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= daysInMonth;
}
