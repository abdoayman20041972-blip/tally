/** إضافة سطر للفاتورة المفتوحة — مسار واحد لكل الأزرار (لوحة الأرقام و+1 ذبح). */
import { useCallback } from 'react';
import type { Unit } from '../../domain/sale';
import type { ProductRow } from '../../data/repos/products';
import { t } from '../../i18n/ar';
import { errorCodeKey } from './sale-errors';
import type { SaleSource } from './sale-source';

export interface AddLineDeps {
  source: SaleSource;
  saleId: string | null;
  nextRev: () => number;
  bumpRev: () => void;
  refreshLines: (id: string) => Promise<void>;
  setBusy: (busy: boolean) => void;
  setMessage: (message: string | null) => void;
}

/** `add` بيرمي الخطأ للنداء اللي فوقه لو الجهاز رفض العملية. */
export function useAddLine(deps: AddLineDeps) {
  const { source, saleId, nextRev, bumpRev, refreshLines, setBusy, setMessage } = deps;

  return useCallback(
    async (product: ProductRow, qty: number) => {
      if (!saleId) return;
      setBusy(true);
      setMessage(null);
      try {
        await source.addLine({
          saleId,
          productId: product.id,
          name: product.name,
          unit: product.unit as Unit,
          qty,
          price: product.price,
          originalPrice: product.price,
          baseRev: nextRev(),
        });
        bumpRev();
        await refreshLines(saleId);
      } catch (error) {
        setMessage(t(errorCodeKey(error)));
      } finally {
        setBusy(false);
      }
    },
    [bumpRev, nextRev, refreshLines, saleId, setBusy, setMessage, source],
  );
}
