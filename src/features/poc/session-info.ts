/** بيانات الجلسة اللي الصفحة بتحتاجها للعرض والكتابة (خطة 7.5 و8.5). */
export interface SessionInfo {
  email: string | null;
  userId: string | null;
  shopId: string;
  /** العضوية نشطة؟ من نفس claims التوكن — الموقوف بياخد shop_id وmember_active=false. */
  memberActive: boolean;
}

export const EMPTY_SESSION: SessionInfo = {
  email: null,
  userId: null,
  shopId: '',
  memberActive: false,
};

type Session = {
  access_token?: string;
  user: { email?: string | null; id: string; app_metadata?: unknown };
} | null;

/**
 * المحل والدور بيتقراوا من claims التوكن نفسه، مش من `user.app_metadata`:
 * الهوك (0016) بيحسبهم من `shop_members` وقت إصدار التوكن وبيحطهم في الـclaims بس،
 * وكائن المستخدم اللي GoTrue بيرجّعه بيحمل `raw_app_meta_data` ومش بيتغيّر.
 * فالحساب اللي اتعمل من الـAdmin API (زي المالك) `app_metadata` بتاعه فاضي،
 * والخانة والزرار كانوا بيتعطّلوا رغم إنه داخل. والتوكن هو نفس المصدر اللي الـRLS
 * بتقرا منه، فالواجهة والسيرفر بيقروا قيمة واحدة.
 */
function readTokenClaims(token: string | undefined): { shopId: string; memberActive: boolean } {
  const none = { shopId: '', memberActive: false };
  const part = token?.split('.')[1];
  if (!part) return none;
  const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
  try {
    const claims = JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))) as {
      app_metadata?: { shop_id?: string; member_active?: boolean };
    };
    const meta = claims.app_metadata;
    return {
      shopId: typeof meta?.shop_id === 'string' ? meta.shop_id : '',
      memberActive: meta?.member_active === true,
    };
  } catch {
    return none;
  }
}

/** بيقرا `shop_id` من claims التوكن — مش من جسم الطلب، عشان العميل ما يزوّرش محله. */
export function readSessionInfo(session: Session): SessionInfo {
  if (!session) return EMPTY_SESSION;
  const claims = readTokenClaims(session.access_token);
  return {
    email: session.user.email ?? null,
    userId: session.user.id,
    shopId: claims.shopId,
    memberActive: claims.memberActive,
  };
}
