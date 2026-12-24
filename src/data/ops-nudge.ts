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
import { queueDirty } from './repos/pending-ops';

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
 * `pending_ops` لحد أول كتابة تانية. الدالة دي بتقرا علامة الطابور وبتفرّغه.
 */
export function resumePendingOps(deps: { dirty?: () => boolean; nudge?: () => void } = {}): void {
  const dirty = deps.dirty ?? queueDirty;
  if (!dirty()) return;
  (deps.nudge ?? nudgeUpload)();
}
