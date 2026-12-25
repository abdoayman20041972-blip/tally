import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config, isSyncConfigured } from '../infra/config';

/** عميل Supabase بالمفتاح العام بس (خطة 7.1). مفيش service_role هنا أبداً. */
export const supabase = isSyncConfigured()
  ? createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true },
    })
  : null;

/**
 * عميل تاني مستقل، من غير أي جلسة محفوظة — ده اللي بيقيس بوابة الصلاحيات
 * (خطة 7.3): لو استخدمنا نفس العميل في القياسين، الاتنين هيقيسوا نفس الجلسة.
 */
export function createAnonClient(): SupabaseClient | null {
  if (!isSyncConfigured()) return null;
  return createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
