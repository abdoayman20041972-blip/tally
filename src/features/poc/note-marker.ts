import type { PocNote } from '../../data/repos/poc-notes';

/**
 * النقطة الحمراء في كارت «نص بيتزامن»: علامة إن النص اتكتب والحساب مش نشط.
 *
 * القيمة بتيجي من العمود المتزامن `written_while_inactive` (0026)، اللي
 * السيرفر بيحسبه في BEFORE INSERT — الواجهة ما بتحسبش ولا بتخمّن حاجة. في
 * قاعدة الجهاز العمود `column.integer`، فالقيمة 1 أو 0؛ ولو الصف لسه في الذاكرة
 * من رد PostgREST ممكن توصل boolean، فبنقبل الاتنين.
 */
export function writtenWhileInactive(note: Pick<PocNote, 'written_while_inactive'>): boolean {
  const value: unknown = note.written_while_inactive;
  return value === true || value === 1;
}
