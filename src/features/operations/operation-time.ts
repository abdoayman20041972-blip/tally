/**
 * وقت العملية في سجل العمليات: يوم وشهر بالاسم وبعدهم الوقت بتوقيت الجهاز.
 *
 * أرقام اليوم والساعة والدقايق بتتلف بعوازل اتجاه لحد ما علامة bidi تانية
 * ما تعكسش ترتيبها جنب النص العربي.
 */
const FORMAT = new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
  day: 'numeric',
  month: 'long',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

export function formatOperationTime(iso: string): string | null {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;

  const parts = FORMAT.formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes): string | undefined =>
    parts.find((item) => item.type === type)?.value;
  const day = part('day');
  const month = part('month');
  const hour = part('hour');
  const minute = part('minute');
  const dayPeriod = part('dayPeriod');
  if (!day || !month || !hour || !minute || !dayPeriod) return null;

  return `\u2066${day}\u2069 ${month} · \u2066${hour}:${minute}\u2069 ${dayPeriod}`;
}
