/**
 * قراءة وكتابة نصوص تجربة المرحلة 0 (PoC).
 * الـSQL هنا بس: الواجهة ما بتعرفش حاجة عن قاعدة الجهاز (خطة 4.3).
 */
import { getDb } from '../db';

export interface PocNote {
  id: string;
  body: string;
  created_at: string;
}

export async function listNotes(limit = 50): Promise<PocNote[]> {
  return getDb().getAll<PocNote>(
    'SELECT id, body, created_at FROM poc_notes ORDER BY created_at DESC LIMIT ?',
    [limit],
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
