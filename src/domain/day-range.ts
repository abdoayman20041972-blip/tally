/**
 * حدود يوم عمل بتوقيت القاهرة (م-1): تاب «ملغية ومعدلة» كان بيقارن
 * `substr(at, 1, 10)` على نص UTC، فكل حدث بين 00:00 و02:00 (03:00 صيفًا)
 * كان بيظهر في اليوم السابق. المقارنة بقت بمدى UTC محسوب من اليوم المحلي.
 *
 * التوقيت الصيفي المصري بيتغيّر عند منتصف الليل، فالساعات المحسوبة بالتوقيت
 * اللي في نص اليوم (12:00) هي التقريب المقبول: يوم التغيير نفسه ممكن يبقى 23
 * أو 25 ساعة، والفرق ساعة واحدة على حافة اليوم.
 */
const ZONE = 'Africa/Cairo';

function offsetMinutes(instant: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: ZONE,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instant));
  const value = (type: string): number =>
    Number(parts.find((part) => part.type === type)?.value ?? '0');
  const asUtc = Date.UTC(
    value('year'),
    value('month') - 1,
    value('day'),
    value('hour'),
    value('minute'),
    value('second'),
  );
  return (asUtc - instant) / 60_000;
}

/** بداية ونهاية اليوم المحلي كـISO UTC — النهاية حصرية. */
export function dayRangeUtc(day: string): { start: string; end: string } {
  const midnight = Date.parse(`${day}T00:00:00Z`);
  if (Number.isNaN(midnight)) {
    return { start: `${day}T00:00:00.000Z`, end: `${day}T00:00:00.000Z` };
  }
  const offset = offsetMinutes(midnight + 12 * 3_600_000);
  const start = midnight - offset * 60_000;
  return { start: new Date(start).toISOString(), end: new Date(start + 86_400_000).toISOString() };
}
