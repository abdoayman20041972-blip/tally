/** هوية المستخدم والمحل الحاليين — مصدر واحد للشاشات وعمليات البيع. */
import { supabase } from '../supabase';

export async function currentUserId(): Promise<string | null> {
  // من غير عميل مصادقة (اختبارات، أو بناء بلا إعدادات) مفيش مستخدم معروف.
  if (!supabase?.auth) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}
