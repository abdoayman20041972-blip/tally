/**
 * حالة اختيار الباسورد في مكان واحد (مولّد/مكتوب + التأكيد + الإظهار + الخطأ)،
 * ونص الخطأ اللي بيتعرض تحت الحقل. الملف مش مكوّن عشان fast-refresh يفضل شغال.
 */
import { useState } from 'react';
import { t } from '../../i18n/ar';
import {
  MIN_PASSWORD_LENGTH,
  type PasswordMode,
  type PasswordProblem,
} from '../../domain/password';

export interface PasswordDraft {
  mode: PasswordMode;
  setMode: (mode: PasswordMode) => void;
  password: string;
  setPassword: (value: string) => void;
  confirmation: string;
  setConfirmation: (value: string) => void;
  revealed: boolean;
  setRevealed: (value: boolean) => void;
  problem: PasswordProblem | null;
  setProblem: (problem: PasswordProblem | null) => void;
  reset: () => void;
}

/** الافتراضي «مولّد» زي الأول؛ أي فتح جديد بيرجّع الحالة للبداية. */
export function usePasswordDraft(): PasswordDraft {
  const [mode, setMode] = useState<PasswordMode>('generated');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [problem, setProblem] = useState<PasswordProblem | null>(null);

  function reset() {
    setMode('generated');
    setPassword('');
    setConfirmation('');
    setRevealed(false);
    setProblem(null);
  }

  return {
    mode,
    setMode,
    password,
    setPassword,
    confirmation,
    setConfirmation,
    revealed,
    setRevealed,
    problem,
    setProblem,
    reset,
  };
}

/** نص مشكلة الباسورد — القاعدة نفسها معروضة تحت الحقل. */
export function passwordProblemText(problem: PasswordProblem): string {
  return problem === 'mismatch'
    ? t('passwordMismatch')
    : t('passwordTooShort', { count: MIN_PASSWORD_LENGTH });
}
