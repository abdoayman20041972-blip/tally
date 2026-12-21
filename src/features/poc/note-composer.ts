/**
 * حالة خانة «اكتب أي حاجة» وزرار «أضف».
 *
 * الكتابة بتحتاج جلسة + `shop_id`، لأن صف بلا `shop_id` بيرفضه RLS وبيسدّ طابور
 * الرفع. قبل كده الحقل والزرار كانوا شغالين وانت مش داخل، والمستخدم يكتب ويضغط
 * ويطلعله رسالة — بنمنع الكتابة من الأول ونقول له السبب.
 */
import { t } from '../../i18n/ar';

export interface NoteSession {
  userId: string | null;
  shopId: string;
}

export interface NoteComposerState {
  disabled: boolean;
  hint: string | null;
}

export function noteComposerState(session: NoteSession): NoteComposerState {
  const disabled = !session.userId || !session.shopId;
  return { disabled, hint: disabled ? t('pocNoteNeedsSignIn') : null };
}
