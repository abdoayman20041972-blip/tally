/**
 * الإعدادات العامة (خطة 4.3). ممنوع رقم سحري في الكود: أي قيمة هنا أو في جدول settings.
 * المفاتيح دي عامة (anon / endpoint) وبتيجي من GitHub Secrets وقت البناء — مفيش سر في الريبو.
 */
const env = import.meta.env;

export const config = {
  appName: 'Tally',
  supabaseUrl: env.VITE_SUPABASE_URL ?? '',
  supabaseAnonKey: env.VITE_SUPABASE_ANON_KEY ?? '',
  powerSyncUrl: env.VITE_POWERSYNC_URL ?? '',
} as const;

export function isSyncConfigured(): boolean {
  return Boolean(config.supabaseUrl && config.supabaseAnonKey && config.powerSyncUrl);
}

/** حدود محلية للوجز (خطة 13.2). */
export const limits = {
  errorLogRows: 500,
  errorMessageMax: 500,
  errorStackMax: 2000,
} as const;
