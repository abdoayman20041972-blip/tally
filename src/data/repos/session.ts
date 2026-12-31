/**
 * هل فيه جلسة مسجّلة على الجهاز؟ (خطة 7.5 و8.3)
 * الشارة محتاجة تعرف الفرق بين «مش داخل» و«جاري المزامنة».
 */
import { supabase } from '../supabase';

export async function hasSession(): Promise<boolean> {
  if (!supabase) return false;
  const { data } = await supabase.auth.getSession();
  return Boolean(data.session);
}

/** بيتابع تغيّر الجلسة، وبيرجّع دالة الفك. */
export function watchSession(listener: (signedIn: boolean) => void): () => void {
  if (!supabase) return () => undefined;
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    listener(Boolean(session));
  });
  return () => data.subscription.unsubscribe();
}
