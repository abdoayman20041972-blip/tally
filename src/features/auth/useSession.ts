/** حالة الجلسة في الواجهة (المرحلة 1، بند 5). */
import { useEffect, useState } from 'react';
import { hasSession, watchSession } from '../../data/repos/session';

export type SessionState = 'checking' | 'signed-in' | 'signed-out';

export function useSession(): SessionState {
  const [state, setState] = useState<SessionState>('checking');

  useEffect(() => {
    let alive = true;
    // فشل قراءة الجلسة ما بيسيبش الشل على «بنتأكد» للأبد: بنعتبره «مش داخل»
    // والمسار بيرجّعه لشاشة الدخول، وأي حدث جلسة بعدها بيصحّح الحالة.
    void hasSession()
      .then((signedIn) => {
        if (alive) setState(signedIn ? 'signed-in' : 'signed-out');
      })
      .catch(() => {
        if (alive) setState('signed-out');
      });
    const stop = watchSession((signedIn) => setState(signedIn ? 'signed-in' : 'signed-out'));
    return () => {
      alive = false;
      stop();
    };
  }, []);

  return state;
}
