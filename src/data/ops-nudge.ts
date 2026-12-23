/**
 * دفعة صريحة لطابور العمليات (المرحلة 2، بند 8 + دَين «دورة الرفع للإنشاء»).
 *
 * إنشاء عميل أو صنف مالوش صف متزامن، فمفيش `CrudEntry` يخلّي PowerSync ينادي
 * `uploadData`، والعملية كانت بتستنى أول كتابة بعدها أو إعادة فتح التطبيق.
 * النسخة المثبتة من الـSDK ما بتعرضش `triggerCrudUpload` على قاعدة الجهاز
 * (شوف DEBT.md)، فالإشارة الصريحة من طبقة المزامنة: بننادي التفريغ نفسه بعد
 * الكتابة. أوفلاين = العملية تفضل في الطابور بنفس `op_id` والـconnector بيكمّل.
 */
import { drainPendingOps, type DrainResult } from './ops-upload';
import { defaultDrainDeps } from './connector';

export interface NudgeDeps {
  /** فيه نت؟ الافتراضي `navigator.onLine`. */
  online?: () => boolean;
  /** التفريغ نفسه — بيتحقن في الاختبارات. */
  drain?: () => Promise<DrainResult>;
}

function browserOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
}

/** بيرجّع true لو جرّب يرفع فعلًا (نجح أو فشل)، وfalse لو أوفلاين أو وقع. */
export async function nudgeOpUpload(deps: NudgeDeps = {}): Promise<boolean> {
  const online = deps.online ?? browserOnline;
  if (!online()) return false;
  const drain = deps.drain ?? (() => drainPendingOps(defaultDrainDeps()));
  try {
    await drain();
    return true;
  } catch {
    // الشبكة وقعت في نص الرفع: العملية لسه في الطابور، ومفيش ضياع.
    return false;
  }
}
