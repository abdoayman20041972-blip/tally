/**
 * وقت العملية في سجل العمليات: تاريخ ووقت بتوقيت الجهاز.
 *
 * `at` متخزن ISO بتوقيت UTC، والعرض لازم يتحوّل لتوقيت الجهاز زي وقت النصوص
 * (note-time.ts). الأرقام لاتينية (`nu-latn`) زي باقي الشاشات.
 */
const FORMAT = new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

export function formatOperationTime(iso: string): string | null {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  return FORMAT.format(at);
}
