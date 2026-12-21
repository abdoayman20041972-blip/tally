/** بيانات الجلسة اللي الصفحة بتحتاجها للعرض والكتابة (خطة 7.5 و8.5). */
export interface SessionInfo {
  email: string | null;
  userId: string | null;
  shopId: string;
}

export const EMPTY_SESSION: SessionInfo = { email: null, userId: null, shopId: '' };

type Session = { user: { email?: string | null; id: string; app_metadata?: unknown } } | null;

/** بيقرا `shop_id` من `app_metadata` — مش من جسم الطلب، عشان العميل ما يزوّرش محله. */
export function readSessionInfo(session: Session): SessionInfo {
  if (!session) return EMPTY_SESSION;
  const meta = session.user.app_metadata as { shop_id?: string } | undefined;
  return {
    email: session.user.email ?? null,
    userId: session.user.id,
    shopId: meta?.shop_id ?? '',
  };
}
