/**
 * قراءة أخطاء الكلاينت للمالك (خطة المرحلة ٧، بند ٦).
 *
 * مفيش جدول محلي ومفيش استريم: `client_errors` صفوف مشروع كاملة، والقراءة
 * استعلام مباشر بسياسة المالك (0090). القرار مسجّل في `DECISIONS.md`.
 *
 * القاعدة اللي بتفرق بين «مفيش أخطاء» و«مش عارف»: فشل الاستعلام مش صفر صفوف.
 * الشاشة بتقول «مش معروف دلوقتي» بدل ما تعرض قايمة فاضية كأنها نظافة.
 */
import { supabase } from '../supabase';

export interface ClientErrorRow {
  id: string;
  device_code: string | null;
  area: string | null;
  message: string | null;
  stack: string | null;
  at: string | null;
  created_at: string;
  read_at: string | null;
}

export type ClientErrorsResult =
  | { status: 'ok'; rows: ClientErrorRow[] }
  | { status: 'offline' }
  | { status: 'error' };

const COLUMNS = 'id, device_code, area, message, stack, at, created_at, read_at';
const LIMIT = 100;

export async function listClientErrors(): Promise<ClientErrorsResult> {
  if (!supabase) return { status: 'offline' };
  const { data, error } = await supabase
    .from('client_errors')
    .select(COLUMNS)
    .order('created_at', { ascending: false })
    .limit(LIMIT);
  if (error) return { status: 'error' };
  return { status: 'ok', rows: (data ?? []) as ClientErrorRow[] };
}

/** «مسح المقروء»: تحديث `read_at` عن طريق الدالة، مش `update` مباشر. */
export async function markClientErrorsRead(ids: string[]): Promise<number | null> {
  if (!supabase || ids.length === 0) return 0;
  const { data, error } = await supabase.rpc('mark_client_errors_read', { p_ids: ids });
  if (error) return null;
  return Number(data ?? 0);
}

/** حذف الصفوف المقروءة — السياسة على السيرفر بتسمح للمالك بس. */
export async function deleteReadClientErrors(): Promise<number | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('client_errors')
    .delete()
    .not('read_at', 'is', null)
    .select('id');
  if (error) return null;
  return Array.isArray(data) ? data.length : 0;
}
