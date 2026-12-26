/**
 * إشارة الرفع الصريحة (المرحلة 2، بند 2 — ودَين «الإنشاء مش متفائل» في DEBT.md).
 *
 * PowerSync بينادي `uploadData` لما يبقى فيه `CrudEntry`: يعني لما كتابة محلية
 * على جدول متزامن تحصل. أنواع الإنشاء (`create_product`، `create_customer`،
 * `reorder_products`، `record_opening_balance`) السيرفر بيولّد لها `id` بنفسه،
 * فمالهاش صف محلي متفائل ولا صدى — فالطابور كان بيستنى أول كتابة تانية أو
 * إعادة فتح التطبيق قبل ما يرفع.
 *
 * الحل: بعد ما العملية تتكتب في القاعدة، البوابة بتنادي الدالة دي، وهي بتفرّغ
 * الطابور فورًا بنفس دالة الرفع اللي الـconnector بيستخدمها (نداء
 * `apply_operation` واحد لكل عملية). مفيش API عام في الـSDK لإجبار دورة الرفع
 * (`triggerCrudUpload` جوّه الـstreaming sync implementation ومش على الواجهة)،
 * فالإشارة من طبقة المزامنة هي الطريق المدعوم — وبنفس المصدر الوحيد للحقيقة.
 *
 * أوفلاين أو من غير إعدادات: بنسيب العلامة `queueDirty` زي ما هي، والـconnector
 * بيفرّغ أول ما الاتصال يرجع — مش بنحرق محاولات على نت مقطوع.
 */
import { isSyncConfigured } from '../infra/config';
import { logError } from '../infra/logger';
import { defaultDrainDeps } from './connector';
import { requestDrain } from './ops-upload';
import { clearQueueDirty, markQueueDirty, queueDirty } from './repos/pending-ops';
import { pendingOpCountOrMissing } from './repos/op-queries';

/** الشرط النقي: إعدادات موجودة ونت شغال. */
export function shouldNudge(configured: boolean, online: boolean): boolean {
  return configured && online;
}

function onlineNow(): boolean {
  // `navigator` مش موجود في الاختبارات على نود، وغالباً true في المتصفح.
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

/**
 * تفريغ الطابور دلوقتي. ما بترميش: فشل الشبكة بيتسجل، والعملية تفضل في
 * الطابور لحد الدورة الجاية (الـconnector بيحاول تاني).
 */
export function nudgeUpload(): void {
  if (!shouldNudge(isSyncConfigured(), onlineNow())) return;
  void requestDrain(defaultDrainDeps()).catch((error: unknown) => {
    logError('sync.nudge', error);
  });
}

/**
 * استئناف الطابور عند فتح التطبيق أو رجوع الشبكة.
 *
 * ليه: الإشارة بعد العملية لوحدها مش كفاية. عملية بحمولة بس (`create_product`،
 * `create_customer`، `reorder_products`، `record_opening_balance`) مالهاش صف
 * محلي ولا `CrudEntry`، فلو اتكتبت أوفلاين الإشارة بتتخطى — ومفيش حاجة بعد كده
 * بتنادي `uploadData` لما النت يرجع أو التطبيق يتقفل ويتفتح، فالعملية تفضل في
 * `pending_ops` لحد أول كتابة تانية.
 *
 * والمصدر هو `pending_ops` نفسها، مش علامة `queueDirty` (مراجعة جيمناي المتكيف،
 * 24 ديسمبر): العلامة في localStorage، وأي فقد ليها (تخزين ممنوع، مسح بيانات
 * الموقع، استثناء في الكتابة) كان بيخلي الشغل المستني ما يرجعش خالص، والصفوف
 * موجودة في القاعدة. العلامة فضلت اختصارًا للـconnector، والقراءة من القاعدة
 * هي اللي بتحسم. القاعدة مش مقروءة (مخطط قديم، مسح، أول فتح)؟ العلامة ترجع.
 */
export interface ResumeDeps {
  /** عدد الصفوف المستنية في `pending_ops` — المصدر الحقيقي. */
  count?: () => Promise<number>;
  /** العلامة: احتياطي لو قراءة القاعدة فشلت. */
  dirty?: () => boolean;
  nudge?: () => void;
}

export async function resumePendingOps(deps: ResumeDeps = {}): Promise<void> {
  let queued: number | null = null;
  try {
    // العدّاد الكامل مش `queued` بس: العملية المحجوزة ورا مراجعة، واللي مستنية
    // قرار المالك، والفاشلة اللي ليها «حاول تاني» كلها شغل لسه ما خلصش — ولو
    // مسحنا العلامة على أساس إن الطابور فاضي، القرار ما بيتحسمش ولا الفاشل
    // بيتعاد (مراجعة جيمناي هليوم، عالي-1).
    queued = await (deps.count ?? pendingOpCountOrMissing)();
  } catch {
    queued = null;
  }

  if (queued === null) {
    if ((deps.dirty ?? queueDirty)()) (deps.nudge ?? nudgeUpload)();
    return;
  }
  if (queued === 0) {
    // مفيش شغل: العلامة القديمة تتشال عشان ما تفضلش تنادي تفريغ فاضي كل دورة.
    clearQueueDirty();
    return;
  }
  // فيه شغل مستني: العلامة تتكتب تاني (لو كانت ضايعة) والتفريغ يبدأ فورًا.
  markQueueDirty();
  (deps.nudge ?? nudgeUpload)();
}
