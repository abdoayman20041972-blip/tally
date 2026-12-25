/**
 * حالة «تراجع» بعد شيل سطر (بند 6).
 *
 * الـundo مربوط بفاتورة واحدة: تبديل التبويب بيلغيه، وإلا الضغط على «تراجع»
 * بيرجّع سطر من فاتورة على فاتورة تانية (مراجعة ميوز، ع-12).
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export interface UndoLine {
  lineId: string;
  name: string;
}

export interface UndoLineState {
  undo: UndoLine | null;
  show: (lineId: string, name: string) => void;
  clear: () => void;
}

export function useUndoLine(saleId: string | null, ms = 5000): UndoLineState {
  const [undo, setUndo] = useState<UndoLine | null>(null);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    setUndo(null);
    if (timer.current) window.clearTimeout(timer.current);
  }, [saleId]);

  const show = useCallback(
    (lineId: string, name: string) => {
      setUndo({ lineId, name });
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setUndo(null), ms);
    },
    [ms],
  );

  const clear = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    setUndo(null);
  }, []);

  return { undo, show, clear };
}
