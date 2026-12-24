/** هوية المستخدم والمحل الحاليين — مصدر واحد للشاشات وعمليات البيع. */
import { supabase } from '../supabase';

export async function currentUserId(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}
