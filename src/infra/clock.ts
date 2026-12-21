/**
 * التاريخ التجاري بتوقيت القاهرة (خطة 5.1): YYYY-MM-DD، مش UTC.
 * الفرق مهم: بعد 10 مساءً بتوقيت القاهرة التاريخ في UTC لسه اليوم اللي فات.
 */
const businessDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function cairoBusinessDate(now: Date = new Date()): string {
  return businessDateFormatter.format(now);
}
