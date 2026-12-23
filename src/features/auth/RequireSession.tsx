/** حارس المسارات: من غير جلسة → شاشة الدخول، ومن غير عضوية مؤكدة → خروج (المرحلة 1، بند 5). */
import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { t } from '../../i18n/ar';
import { useSession } from './useSession';
import { usePinGate } from '../pin/usePinGate';
import { LockScreen } from '../pin/LockScreen';
import { currentUserId } from '../../app/auth-operations';
import { leaveBlockedAccount } from '../../app/sign-out';
import {
  lookupMyMembership,
  peekMyMembership,
  MEMBERSHIP_WATCHDOG_MS,
  type MembershipLookup,
} from '../../data/repos/membership';
import { withTimeout } from '../../infra/with-timeout';
import { decideSessionGate } from './session-gate';

/**
 * حالة فحص العضوية للجلسة المحفوظة (مراجعة 9، 2.3):
 * - `checking`: لسه بيحصل — مفيش محتوى محمي بيظهر.
 * - `ok`: عضوية سليمة، والمحتوى بيتفتح.
 * - `blocked`: مفيش صف أو الصف موقوف/مشال — خروج.
 * - `offline`: الفحص نفسه فشل (شبكة/أوفلاين) — كمّل محليًا، فرع صريح لوحده.
 */
type MembershipCheck = 'checking' | 'ok' | 'blocked' | 'offline';

export function RequireSession({ children }: { children: React.ReactNode }) {
  const state = useSession();
  const gate = usePinGate();
  const syncOwner = gate.syncOwner;
  const applyOwnerReset = gate.applyOwnerReset;
  const [check, setCheck] = useState<MembershipCheck>(() => {
    // نتيجة لسه صالحة = مفيش شاشة انتظار عند التنقّل.
    const cached = peekMyMembership();
    if (!cached) return 'checking';
    // نفس قرار البوابة، مش تعيين يدوي: صف موقوف بيرجع status 'ok' مع active=false.
    return decideSessionGate(cached);
  });

  useEffect(() => {
    if (state !== 'signed-in') return;
    let alive = true;
    void (async () => {
      // الرفض والمهلة الاتنين «الفحص فشل» (offline) مش انتظار مفتوح: من غير كده
      // الشاشة تفضل على «بنتأكد من حسابك» ومفيش طريق رجوع منها.
      let lookup: MembershipLookup;
      try {
        lookup = await withTimeout(lookupMyMembership(), MEMBERSHIP_WATCHDOG_MS, 'membership_gate');
      } catch {
        lookup = { status: 'error' };
      }
      if (!alive) return;
      const decision = decideSessionGate(lookup);
      if (decision === 'offline') {
        setCheck('offline');
        return;
      }
      if (decision === 'blocked') {
        setCheck('blocked');
        await leaveBlockedAccount();
        return;
      }
      // تزامن الـPIN بعد تأكيد العضوية بس — حساب غير مؤكد ما يمسحش PIN غيره (2.3/2.4).
      const userId = await currentUserId();
      if (!alive) return;
      syncOwner(userId);
      applyOwnerReset(lookup.status === 'ok' ? lookup.membership.pin_reset_at : null);
      setCheck('ok');
    })();
    return () => {
      alive = false;
    };
  }, [state, syncOwner, applyOwnerReset]);

  if (state === 'checking') return null;
  if (state === 'signed-out') return <Navigate to="/login" replace />;
  if (check === 'checking') return <p className="muted">{t('membershipChecking')}</p>;
  if (check === 'blocked') return <Navigate to="/login" replace />;
  // الـPIN (لو معمول) بيتطلب عند الفتح وبعد الخمول — قبل أي محتوى.
  if (gate.state === 'locked') return <LockScreen gate={gate} />;
  return <>{children}</>;
}
