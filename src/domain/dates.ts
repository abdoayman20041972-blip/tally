/**
 * التاريخ التجاري (`YYYY-MM-DD` بتوقيت القاهرة).
 *
 * الشكل لوحده مش كفاية: `2026-02-31` بيمر من أي regex وبيوصل لبوابة الكتابة
 * كخطأ عام (مراجعة جيمناي هليوم، عالي-9). الفحص هنا بيتأكد إن اليوم موجود في
 * الشهر فعلًا.
 */
const SHAPE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ARABIC_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g;

/** أرقام عربية/هندية ← إنجليزية، عشان التاريخ اللي بيتكتب بالعربي يعدّي. */
function asciiDigits(value: string): string {
  return value.replace(ARABIC_DIGITS, (digit) => {
    const code = digit.charCodeAt(0);
    const base = code >= 0x06f0 ? 0x06f0 : 0x0660;
    return String(code - base);
  });
}

/** التاريخ بصيغة `YYYY-MM-DD` إنجليزية — ده اللي بيتبعت للسيرفر. */
export function toIsoDate(value: string): string {
  return asciiDigits(value.trim());
}

export function isBusinessDate(value: string): boolean {
  const match = SHAPE.exec(toIsoDate(value));
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  // نطاق معقول: تاريخ تجاري لمحل، مش 1900 ولا 9999.
  if (year < 2000 || year > 2100) return false;
  if (month < 1 || month > 12 || day < 1) return false;
  // اليوم صفر من الشهر اللي بعده = آخر يوم في الشهر ده.
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= daysInMonth;
}

/**
 * تاريخ اليوم بتوقيت الجهاز (`YYYY-MM-DD`).
 *
 * `new Date().toISOString().slice(0, 10)` بيحسب بـUTC، فبين منتصف الليل و02:00
 * بتوقيت القاهرة بيرجّع يوم أمس — والفلوس كانت بتتسجل في اليوم الغلط
 * (جولة الفحص الخارجي، متوسط-12).
 */
export function todayLocal(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** الشهر الحالي بتوقيت الجهاز (`YYYY-MM`) — نفس سبب `todayLocal`. */
export function currentMonthLocal(now: Date = new Date()): string {
  return todayLocal(now).slice(0, 7);
}

const CAIRO_CLOCK = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Africa/Cairo',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** إزاحة القاهرة عن UTC بالدقايق في اللحظة دي (+120 شتاءً، +180 صيفًا). */
export function cairoOffsetMinutes(at: Date): number {
  const parts = CAIRO_CLOCK.formatToParts(at);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    value('year'),
    value('month') - 1,
    value('day'),
    value('hour'),
    value('minute'),
    value('second'),
  );
  return Math.round((asUtc - at.getTime()) / 60000);
}

/**
 * مُعدِّل SQLite لتحويل تاريخ UTC لتاريخ القاهرة: `date(voided_at, ?)`.
 * SQLite مفيهاش قاعدة مناطق زمنية، فبندبعت الإزاحة كبارامتر بدل `localtime`
 * اللي بيتبع توقيت الجهاز (مراجعة موحّدة، متوسطة-10).
 */
export function cairoOffsetModifier(date: string): string {
  const minutes = cairoOffsetMinutes(new Date(`${date}T12:00:00Z`));
  return `${minutes >= 0 ? '+' : ''}${minutes} minutes`;
}

/** لحظة بداية يوم القاهرة `YYYY-MM-DD` بالمللي ثانية. */
export function cairoDayStart(date: string): number {
  const utcMidnight = Date.parse(`${date}T00:00:00Z`);
  return utcMidnight - cairoOffsetMinutes(new Date(utcMidnight)) * 60000;
}
