/**
 * قراءة وكتابة نصوص تجربة المرحلة 0 (PoC).
 * الـSQL هنا بس: الواجهة ما بتعرفش حاجة عن قاعدة الجهاز (خطة 4.3).
 */
import { getDb } from '../db';

export interface PocNote {
  id: string;
  body: string;
  created_at: string;
  /**
   * 1 = النص اتكتب والحساب مش نشط (0 = عادي).
   * العمود بيتحسب على السيرفر في BEFORE INSERT (0026) وبيوصل من المزامنة،
   * فالمالك بيشوف العلامة على جهازه من غير أي استعلام زيادة.
   */
  written_while_inactive: number;
}

/**
 * نصوص المحل اللي داخل بيه بس.
 *
 * ليه الفلتر هنا مش في الاستريم: استريم PowerSync في المرحلة 0 مفتوح
 * (`SELECT * FROM poc_notes` في `powersync/sync-streams.yaml`) وبيوصل لكل جهاز
 * صفوف **كل** المحلات، لأن النسخ المباشر مش بيطبق RLS. فلو القراءة المحلية
 * مافلترتش، حساب تاني على نفس الجهاز بيشوف نصوص حساب قبله.
 *
 * الفلتر هنا بيحمي العرض؛ العزل الحقيقي على مستوى الاستريم مؤجل للمرحلة 1
 * (شوف DEBT.md)، وبيحتاج JWT claim في إعداد PowerSync.
 */
export async function listNotes(shopId: string, limit = 50): Promise<PocNote[]> {
  // مش داخل بمحل؟ مفيش صفوف تتعرض (ومافيش استعلام أصلاً).
  if (!shopId) return [];
  return getDb().getAll<PocNote>(
    'SELECT id, body, created_at, written_while_inactive FROM poc_notes WHERE shop_id = ? ORDER BY created_at DESC LIMIT ?',
    [shopId, limit],
  );
}

export async function addNote(note: {
  id: string;
  shopId: string;
  body: string;
  createdBy: string;
  createdAt: string;
}): Promise<void> {
  await getDb().execute(
    'INSERT INTO poc_notes (id, shop_id, body, created_by, created_at) VALUES (?, ?, ?, ?, ?)',
    [note.id, note.shopId, note.body, note.createdBy, note.createdAt],
  );
}
