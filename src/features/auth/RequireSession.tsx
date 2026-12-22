/** حارس المسارات: من غير جلسة → شاشة الدخول (المرحلة 1، بند 5). */
import { useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { useSession } from './useSession';
import { usePinGate } from '../pin/usePinGate';
import { LockScreen } from '../pin/LockScreen';
import { currentUserId, signOutLocal } from '../../app/auth-operations';
import { getMyMembership } from '../../data/repos/membership';
import { membershipState } from '../../domain/auth';

export function RequireSession({ children }: { children: React.ReactNode }) {
  const state = useSession();
  const gate = usePinGate();
  const syncOwner = gate.syncOwner;
  const applyOwnerReset = gate.applyOwnerReset;

  // جلسة محفوظة بتتعاد عليها العضوية، والـPIN بيتزامن مع صاحبه وطلب الإلغاء
  // (مراجعة 8: 2.3، 2.4، 1.3).
  useEffect(() => {
    if (state !== 'signed-in') return;
    let alive = true;
    void (async () => {
      const userId = await currentUserId();
      if (!alive) return;
      syncOwner(userId);
      const member = await getMyMembership();
      if (!alive || !member) return;
      if (membershipState(member.active, member.removed_at) !== 'ok') {
        await signOutLocal();
        return;
      }
      applyOwnerReset(member.pin_reset_at);
    })();
    return () => {
      alive = false;
    };
  }, [state, syncOwner, applyOwnerReset]);

  if (state === 'checking') return null;
  if (state === 'signed-out') return <Navigate to="/login" replace />;
  // الـPIN (لو معمول) بيتطلب عند الفتح وبعد الخمول — قبل أي محتوى.
  if (gate.state === 'locked') return <LockScreen gate={gate} />;
  return <>{children}</>;
}
