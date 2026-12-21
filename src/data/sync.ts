/**
 * دورة حياة الاتصال بالمزامنة (خطة 8.3 و8.5): الدخول مرة واحدة.
 * الاتصال بيحصل عند فتح التطبيق لو فيه جلسة محفوظة، وبيتابع تغيّر الجلسة:
 * دخول → اتصال، خروج → فصل.
 */
import { isSyncConfigured } from '../infra/config';
import { logError } from '../infra/logger';
import { SupabaseConnector } from './connector';
import { getDb } from './db';
import { supabase } from './supabase';

let started = false;
let connecting: Promise<void> | null = null;

/** بيوصل المزامنة لو فيه جلسة، وبيتجاهل لو متوصلة أصلاً. */
export async function connectSync(): Promise<void> {
  if (!isSyncConfigured() || !supabase) return;
  const db = getDb();
  if (db.currentStatus?.connected) return;
  if (connecting) return connecting;

  const attempt = db
    .connect(new SupabaseConnector())
    .catch((error: unknown) => {
      logError('sync.connect', error);
      throw error;
    })
    .finally(() => {
      connecting = null;
    });
  connecting = attempt;
  return attempt;
}

export async function disconnectSync(): Promise<void> {
  const db = getDb();
  if (!db.currentStatus?.connected) return;
  await db.disconnect();
}

/**
 * بينادى مرة واحدة عند فتح التطبيق. بيربط الاتصال بالجلسة المحفوظة
 * وبأي تغيّر جلسة بعد كده (دخول/خروج/تجديد توكن).
 */
export function startSyncSession(): void {
  if (started || !isSyncConfigured() || !supabase) return;
  started = true;
  const client = supabase;

  // الاتصال بيتأجل بره كولباك الـauth: supabase-js بيمنع نداء auth جوه الكولباك نفسه.
  const later = (work: () => void) => window.setTimeout(work, 0);

  void client.auth.getSession().then(({ data }) => {
    if (data.session) later(() => void connectSync().catch(() => undefined));
  });

  client.auth.onAuthStateChange((event, session) => {
    if (session) {
      if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') {
        later(() => void connectSync().catch(() => undefined));
      }
      return;
    }
    if (event === 'SIGNED_OUT')
      later(() => void disconnectSync().catch((error) => logError('sync.disconnect', error)));
  });
}
