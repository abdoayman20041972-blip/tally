/**
 * حالة خانة «اكتب أي حاجة» وزرار «أضف».
 *
 * الكتابة بتحتاج جلسة + `shop_id` + عضوية نشطة، لأن صف بلا `shop_id` (أو من عضو
 * موقوف) بيرفضه RLS وبيسدّ طابور الرفع. قبل كده الحقل والزرار كانوا شغالين وانت
 * مش داخل، والمستخدم يكتب ويضغط ويطلعله رسالة — بنمنع الكتابة من الأول ونقول له السبب.
 */
import { t } from '../../i18n/ar';

export interface NoteSession {
  userId: string | null;
  shopId: string;
  /**
   * `member_active` من claims التوكن. اختياري لأن النداءات القديمة/الاختبارات
   * ما كانتش بتعرفه؛ لو مش موجود بنسيب القرار للسيرفر زي الأول.
   */
  memberActive?: boolean;
}

export interface NoteComposerState {
  disabled: boolean;
  hint: string | null;
}

export function noteComposerState(session: NoteSession): NoteComposerState {
  if (!session.userId) return { disabled: true, hint: t('pocNoteNeedsSignIn') };
  // موقوف: الهوك بيبعت shop_id مع member_active=false، وRLS بترفض كتابته.
  if (session.memberActive === false) return { disabled: true, hint: t('authDisabled') };
  if (!session.shopId) return { disabled: true, hint: t('pocNoteNeedsSignIn') };
  return { disabled: false, hint: null };
}
