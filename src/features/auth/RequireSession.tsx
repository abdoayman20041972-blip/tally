/** حارس المسارات: من غير جلسة → شاشة الدخول (المرحلة 1، بند 5). */
import { Navigate } from 'react-router-dom';
import { useSession } from './useSession';

export function RequireSession({ children }: { children: React.ReactNode }) {
  const state = useSession();
  if (state === 'checking') return null;
  if (state === 'signed-out') return <Navigate to="/login" replace />;
  return <>{children}</>;
}
