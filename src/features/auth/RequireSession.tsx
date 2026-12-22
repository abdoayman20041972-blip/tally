/** حارس المسارات: من غير جلسة → شاشة الدخول (المرحلة 1، بند 5). */
import { Navigate } from 'react-router-dom';
import { useSession } from './useSession';
import { usePinGate } from '../pin/usePinGate';
import { LockScreen } from '../pin/LockScreen';

export function RequireSession({ children }: { children: React.ReactNode }) {
  const state = useSession();
  const gate = usePinGate();
  if (state === 'checking') return null;
  if (state === 'signed-out') return <Navigate to="/login" replace />;
  // الـPIN (لو معمول) بيتطلب عند الفتح وبعد الخمول — قبل أي محتوى.
  if (gate.state === 'locked') return <LockScreen gate={gate} />;
  return <>{children}</>;
}
