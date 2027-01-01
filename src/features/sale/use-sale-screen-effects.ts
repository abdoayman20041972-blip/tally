/**
 * تأثيرات صغيرة في `SaleScreen`: رسالة الاستلام اللي بتيجي مع التنقّل،
 * والملاحظة اللي بتتبع الفاتورة المعروضة.
 */
import { useEffect } from 'react';

export function useTakenOverMessage(
  state: unknown,
  setMessage: (message: string) => void,
  text: string,
): void {
  useEffect(() => {
    const taken = (state as { takenOver?: string } | null)?.takenOver;
    if (taken) setMessage(`${text} ${taken}`);
  }, [state, setMessage, text]);
}

export function useNoteDraft(
  sale: { id: string; note: string | null } | null | undefined,
  setNote: (note: string) => void,
): void {
  useEffect(() => setNote(sale?.note ?? ''), [sale?.id, sale?.note, setNote]);
}
