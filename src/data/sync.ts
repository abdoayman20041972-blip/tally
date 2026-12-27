/**
 * دورة حياة الاتصال بالمزامنة (خطة 8.3 و8.5): الدخول مرة واحدة.
 * الاتصال بيحصل عند فتح التطبيق لو فيه جلسة محفوظة، وبيتابع تغيّر الجلسة:
 * دخول → اتصال، خروج → فصل.
 */
import { isSyncConfigured } from '../infra/config';
import { logError } from '../infra/logger';
import { clearAllUploadAttempts } from './upload-attempts';
import { clearFailedUploads } from './failed-uploads';
import { clearSyncIssue } from './sync-errors';
import { clearDeviceCode } from './repos/device';
import { clearQueueDirty } from './repos/pending-ops';
import {
  clearQueueJournal,
  journalQueue,
  readQueueJournal,
  readQueueRows,
  restoreQueueRows,
} from './repos/queue-carry';
import { resumePendingOps } from './ops-nudge';
import { SupabaseConnector } from './connector';
import { getDb } from './db';
import {
  clearSchemaMismatch,
  isSchemaMismatchError,
  markSchemaMismatch,
} from './repos/schema-mismatch';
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
    .then(() => {
      // اتصل = مفيش عدم تطابق؛ العلم القديم لازم يختفي وإلا الكارت يفضل ظاهر.
      clearSchemaMismatch();
      // فيه عمليات في الطابور من جلسة سابقة (اتكتبت أوفلاين، أو تطبيق اتقفل
      // قبل الرفع)؟ الاتصال لحظة الإرسال: من غير النداء ده مفيش حاجة بتنادي
      // `uploadData` لو مفيش `CrudEntry`، والعملية تفضل مستنية كتابة تانية.
      // النداء بيقرا `pending_ops` نفسها، فالعلامة لو ضاعت الشغل ما يضيعش.
      void resumePendingOps();
    })
    .catch((error: unknown) => {
      logError('sync.connect', error);
      // عدم تطابق المخطط مالوش حل غير التصفير — لازم يوصل للواجهة مش يتبلع.
      if (isSchemaMismatchError(error)) markSchemaMismatch(String(error));
      throw error;
    })
    .finally(() => {
      connecting = null;
    });
  connecting = attempt;
  return attempt;
}

/**
 * فصل واحد بس في المرة: signOut بينادي فصل من مكانين (الزر، وonAuthStateChange)
 * فالاتنين بيتسلسلوا على نفس الـpromise بدل ما يتزاحموا على قاعدة الجهاز.
 * المسح مسار منفصل: ما يندمجش أبداً في فصل عادي، وإلا المسح ما يحصلش والمستخدم يشوف نجاح كاذب.
 */
let disconnecting: Promise<void> | null = null;
let clearing: { clearLocal: boolean; promise: Promise<void> } | null = null;

export function disconnectSync(): Promise<void> {
  // مفيش خروج بدري على !connected: الفصل لازم يشتغل حتى لو الحالة اتغيّرت في النص.
  if (disconnecting) return disconnecting;
  const run = getDb()
    .disconnect()
    .catch((error: unknown) => {
      logError('sync.disconnect', error);
    })
    .finally(() => {
      disconnecting = null;
    });
  disconnecting = run;
  return run;
}

/**
 * فصل + مسح بيانات المزامنة (خطة 8.5).
 * - المسح مسار منفصل عن الفصل العادي: ما يندمجش في فصل شغال أبداً.
 * - مسح بنفس النوع شغال؟ بنرجع نفس الـpromise. نوع مختلف (clearLocal صح/غلط)؟
 *   بنسلسل بعده، عشان مسح كامل ما ياخدش نتيجة مسح جزئي.
 * - الخطأ بيطلع للمستخدم مش بيتبلع.
 */
export function disconnectAndClearSync(options: { clearLocal: boolean }): Promise<void> {
  if (clearing?.clearLocal === options.clearLocal) return clearing.promise;
  const previous = clearing?.promise ?? null;
  // const مقصود: الـfinally بيتنفذ بعد التخصيص، فالمرجع لسه صح.
  const promise: Promise<void> = (async () => {
    if (previous) await previous.catch(() => undefined);
    if (disconnecting) await disconnecting.catch(() => undefined);
    await getDb().disconnectAndClear({ clearLocal: options.clearLocal });
  })().finally(() => {
    if (clearing?.promise === promise) clearing = null;
  });
  clearing = { clearLocal: options.clearLocal, promise };
  return promise;
}

/**
 * بيانات المزامنة اللي مش جوه قاعدة PowerSync (localStorage): عدّاد المحاولات،
 * قايمة «فشل رفعه»، آخر مشكلة مزامنة، وكود الجهاز. كلها ملك المزامنة، فبتتمسح
 * مع المسح القسري — وإلا عدّاد محاولات قديم يخلي أول صف جديد يروح dead-letter.
 */
export function clearSyncLocalState(): void {
  clearAllUploadAttempts();
  clearFailedUploads();
  clearSyncIssue();
  clearDeviceCode();
  // الطابور نفسه جوه القاعدة اللي اتمسحت؛ العلامة لازم تختفي معاه.
  clearQueueDirty();
}

/**
 * مخرج قسري: خروج محلي + مسح كل بيانات الجهاز مهما كان الطابور.
 * بيتنادى من «تفاصيل المزامنة» لما المستخدم يقرر يتخلى عن الصفوف اللي مش متزامنة،
 * عشان مايبقاش محبوس على جهازه لو صف عالق.
 *
 * أوفلاين: supabase-js بيمسح الجلسة محلياً قبل ما يبعت الطلب، فبيرجّع error لو
 * الطلب وقع. لو مفيش جلسة بعد الخطأ، الفصل حصل فعلاً — نكمّل بدل ما نرمي، وإلا
 * المخرج المخصص للحالة دي ما بيشتغلش من أول مرة.
 */
export async function forceClearDevice(): Promise<void> {
  if (supabase) {
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) {
      let session: unknown = 'unknown';
      try {
        const { data, error: sessionError } = await supabase.auth.getSession();
        // خطأ مرجّع من getSession = مش متأكدين إن الجلسة راحت → نفشل بأمان.
        session = sessionError ? 'unknown' : data.session;
      } catch {
        /* مش قادرين نتأكد — بنفشل بأمان ونخلي المستخدم يعيد */
      }
      if (session) throw error;
    }
  }
  // الترتيب مقصود: مسح القاعدة الأول (أكبر خطوة وليها احتمال فشل)، وبعديه بيانات
  // المزامنة المحلية. لو اتعكسوا وفشل مسح القاعدة، الحمولات وقايمة «فشل رفعه»
  // بيكونوا اتدمرُوا والجلسة راحت، والمستخدم شايف «ما تمّش» وحاجة مش هترجع.
  await disconnectAndClearSync({ clearLocal: true });
  clearSyncLocalState();
}

const LAST_USER_KEY = 'tally.last_user.v1';

/** آخر حساب سجّل دخول على الجهاز ده (مش سر، مجرد معرّف للمقارنة). */
export function readLastUserId(): string | null {
  try {
    return localStorage.getItem(LAST_USER_KEY);
  } catch {
    return null;
  }
}

/**
 * تبديل الحساب على نفس الجهاز (تطبيق محلات: جهاز واحد، أكتر من حساب).
 *
 * لو اللي داخل غير آخر واحد سجّل هنا، بنمسح بيانات المستخدم القديم — صفوف
 * `poc_notes` المحلية والعدّاد (جوه قاعدة الجهاز) وكود الجهاز والطابور — **قبل**
 * ما المزامنة تبدأ، عشان مايشوفش صفوف حد تاني ولو للحظة. نفس المستخدم: مفيش أي
 * مسح، عشان مايتعملش تنزيل كامل كل مرة يفتح التطبيق.
 *
 * بيرجّع true لو حصل تبديل.
 */
export async function prepareLocalUser(userId: string): Promise<boolean> {
  // تبديل حساب اتقطع في النص (مسح تم والرجوع ما تمّش): الطابور محفوظ في المجلة،
  // وبنرجّعه قبل أي حاجة تانية.
  const journal = readQueueJournal();
  if (journal.length > 0) {
    await restoreQueueRows(journal);
    clearQueueJournal();
  }
  const last = readLastUserId();
  if (last === userId) return false;
  if (last !== null) {
    // الطابور بيعدّي تبديل الحساب: شغل حد مستني الرفع ما بيضيعش لما حد تاني
    // يسجّل على نفس الجهاز (خطة المرحلة 3، بند 5). الصفوف بترجع بعد المسح،
    // والرفع بيفلتر بصاحب العملية فما بيترفعش شغل حد بحساب حد.
    const queue = await readQueueRows();
    // نسخة على التخزين المحلي قبل المسح: إغلاق في النص كان بيضيع الطابور كله.
    // مش قادر أكتبها؟ التبديل بيتأجل: المسح من غير نسخة = ضياع صامت.
    if (!journalQueue(queue)) {
      throw new Error('queue_carry_failed');
    }
    await disconnectAndClearSync({ clearLocal: true });
    clearSyncLocalState();
    await restoreQueueRows(queue);
    clearQueueJournal();
  }
  try {
    localStorage.setItem(LAST_USER_KEY, userId);
  } catch {
    /* التخزين ممكن يكون ممنوع — المقارنة هتتكرر المرة الجاية */
  }
  return last !== null;
}

/**
 * بينادى مرة واحدة عند فتح التطبيق. بيربط الاتصال بالجلسة المحفوظة
 * وبأي تغيّر جلسة بعد كده (دخول/خروج/تجديد توكن).
 */
export function startSyncSession(): void {
  if (started || !isSyncConfigured() || !supabase) return;
  started = true;
  // رجوع الشبكة: نفس سبب الاستئناف عند الاتصال — عملية بحمولة بس مالهاش
  // `CrudEntry`، فمفيش حاجة بتنادي الرفع لما النت يرجع.
  window.addEventListener('online', () => {
    void resumePendingOps();
  });
  const client = supabase;

  // الاتصال بيتأجل بره كولباك الـauth: supabase-js بيمنع نداء auth جوه الكولباك نفسه.
  const later = (work: () => void) => window.setTimeout(work, 0);

  void client.auth.getSession().then(({ data }) => {
    const userId = data.session?.user.id;
    if (!userId) return;
    // تبديل الحساب بيتحل قبل الاتصال، مش بعده.
    later(
      () =>
        void prepareLocalUser(userId)
          .then(() => connectSync())
          .catch((error) => logError('sync.prepareUser', error)),
    );
  });

  client.auth.onAuthStateChange((event, session) => {
    if (session) {
      // SIGNED_IN جوه نفس الـSPA معناها حساب (ممكن) مختلف: نجهّز بياناته
      // المحلية قبل الاتصال، وإلا صفوف الحساب السابق تفضل في SQLite
      // (مراجعة هليوم، حرج-4).
      if (event === 'SIGNED_IN') {
        const userId = session.user.id;
        later(
          () =>
            void prepareLocalUser(userId)
              .then(() => connectSync())
              .catch((error) => logError('sync.prepareUser', error)),
        );
        return;
      }
      if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') {
        // نفس الحساب عادةً، بس لو الحساب اتغيّر (إعادة تحميل بحساب تاني)
        // التجهيز لازم يسبق الاتصال برضه (مراجعة 12).
        const userId = session.user.id;
        later(
          () =>
            void prepareLocalUser(userId)
              .then(() => connectSync())
              .catch((error) => logError('sync.prepareUser', error)),
        );
      }
      return;
    }
    if (event === 'SIGNED_OUT')
      later(() => void disconnectSync().catch((error) => logError('sync.disconnect', error)));
  });
}
