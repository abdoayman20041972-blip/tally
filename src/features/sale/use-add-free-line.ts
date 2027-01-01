/** إضافة سطر حرّ (0094) — نفس مسار `useAddLine` بس بالاسم بدل صنف مسجّل. */
import { useCallback } from 'react';
import type { Unit } from '../../domain/sale';
import { t } from '../../i18n/ar';
import { errorCodeKey } from './sale-errors';
import type { AddLineDeps } from './use-add-line';

export interface FreeLineInput {
  name: string;
  unit: Unit;
  qty: number;
  price: number;
}

/** بيرجع `true` لو السطر اتضاف؛ الرفض بيتحوّل لرسالة عربية زي باقي الشاشة. */
export function useAddFreeLine(deps: AddLineDeps) {
  const { source, saleId, nextRev, bumpRev, refreshLines, setBusy, setMessage } = deps;

  return useCallback(
    async (input: FreeLineInput): Promise<boolean> => {
      if (!saleId) return false;
      setBusy(true);
      setMessage(null);
      try {
        await source.addFreeLine({
          saleId,
          name: input.name,
          unit: input.unit,
          qty: input.qty,
          price: input.price,
          baseRev: nextRev(),
        });
        bumpRev();
        await refreshLines(saleId);
        return true;
      } catch (error) {
        setMessage(t(errorCodeKey(error)));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [bumpRev, nextRev, refreshLines, saleId, setBusy, setMessage, source],
  );
}
