/**
 * ورقة «صنف حرّ» (0094): حالتها واقتراحاتها بعيد عن `SaleScreen`.
 *
 * الاقتراحات آخر الأسماء الحرّة في المحل، وبتتقرا وقت فتح الورقة بس — مش مع
 * كل رسم للشاشة.
 */
import { useEffect, useState } from 'react';
import type { SaleSource } from './sale-source';

export interface FreeItemSheetState {
  open: boolean;
  names: string[];
  setOpen: (open: boolean) => void;
}

export function useFreeItemSheet(source: SaleSource): FreeItemSheetState {
  const [open, setOpen] = useState(false);
  const [names, setNames] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    let live = true;
    void source.freeItemNames().then((rows) => {
      if (live) setNames(rows);
    });
    return () => {
      live = false;
    };
  }, [open, source]);

  return { open, names, setOpen };
}
