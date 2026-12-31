/**
 * وقت النص المعروض في كارت «نص بيتزامن».
 *
 * `created_at` بيتخزن ISO بتوقيت UTC (وده الصح للتخزين والمزامنة)، لكن العرض
 * كان بياخد `slice(11, 19)` من النص الخام — يعني المستخدم في القاهرة كان يشوف
 * 21:43 بدل 23:43. العرض لازم يتحوّل لتوقيت الجهاز.
 *
 * التنسيق عربي مقروء بأرقام لاتينية (`nu-latn`): قاعدة المشروع بتمنع الأرقام
 * العربية-الهندية في الواجهة.
 */
const TIME_FORMAT = new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
});

export interface NoteTimeOptions {
  /** توقيت المكان المطلوب عرض الوقت بيه. الافتراضي: توقيت الجهاز. */
  timeZone?: string;
}

/** بيرجّع الوقت مقروء بتوقيت الجهاز، أو null لو النص مش تاريخ صالح. */
export function formatNoteTime(iso: string, options: NoteTimeOptions = {}): string | null {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  if (!options.timeZone) return TIME_FORMAT.format(at);
  return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: options.timeZone,
  }).format(at);
}
