/**
 * كتابات شاشة البيع (المرحلة 3، بند 6–10): فتح، شيل سطر، تراجع، ملاحظة، إلغاء،
 * وإتمام. كل واحدة بتعدّي على `source` (بوابة الكتابة) وبتقرا `nextRev` قبل
 * العملية — الشاشة بتفضل عرض وتنسيق.
 *
 * مقسوم من `SaleScreen` حسب المسؤولية (قاعدة الـ300 سطر): الحالة والقراءة في
 * `useSaleData`، والكتابة هنا، والتفاعل في الشاشة.
 */
import { useCallback } from 'react';
import { t } from '../../i18n/ar';
import type { CustomerRow } from '../../domain/customers';
import type { SaleLineRow, SaleRow } from '../../data/repos/sales';
import type { SaleSource } from './sale-source';
import type { UndoLine } from './use-undo-line';
import { errorCodeKey } from './sale-errors';

export interface SaleActionsInput {
  source: SaleSource;
  saleId: string | null;
  sale: SaleRow | null;
  nextRev: () => number;
  bumpRev: () => void;
  refreshLines: (saleId: string) => Promise<void>;
  reload: (saleId: string | null) => Promise<void>;
  setBusy: (busy: boolean) => void;
  setMessage: (message: string | null) => void;
  noteDraft: string;
  undo: UndoLine | null;
  showUndo: (lineId: string, name: string) => void;
  clearUndo: () => void;
  onFinished?: (saleId: string) => void;
}

export function useSaleActions(input: SaleActionsInput) {
  const {
    source,
    saleId,
    sale,
    nextRev,
    bumpRev,
    refreshLines,
    reload,
    setBusy,
    setMessage,
    noteDraft,
    undo,
    showUndo,
    clearUndo,
    onFinished,
  } = input;

  const create = useCallback(async () => {
    setBusy(true);
    setMessage(null);
    try {
      const created = await source.create();
      await reload(created.saleId);
    } catch (error) {
      setMessage(t(errorCodeKey(error)));
    } finally {
      setBusy(false);
    }
  }, [reload, setBusy, setMessage, source]);

  const remove = useCallback(
    async (line: SaleLineRow) => {
      if (!saleId || !sale) return;
      try {
        await source.updateLine({ saleId, lineId: line.id, baseRev: nextRev(), removed: true });
        bumpRev();
        await refreshLines(saleId);
        showUndo(line.id, line.name_snapshot);
      } catch (error) {
        setMessage(t(errorCodeKey(error)));
      }
    },
    [bumpRev, nextRev, refreshLines, sale, saleId, setMessage, showUndo, source],
  );

  const undoLine = useCallback(async () => {
    if (!saleId || !sale || !undo) return;
    clearUndo();
    try {
      await source.updateLine({ saleId, lineId: undo.lineId, baseRev: nextRev(), removed: false });
      bumpRev();
      await refreshLines(saleId);
    } catch (error) {
      setMessage(t(errorCodeKey(error)));
    }
  }, [bumpRev, clearUndo, nextRev, refreshLines, sale, saleId, setMessage, source, undo]);

  const saveNote = useCallback(async () => {
    if (!saleId || !sale) return;
    // مفيش تغيير؟ مفيش عملية: onBlur كان بيبعت ملاحظة كل مرة فتزيد rev (عالي-6).
    if ((noteDraft.trim() || null) === (sale.note ?? null)) return;
    try {
      await source.setNote({ saleId, baseRev: nextRev(), note: noteDraft.trim() || null });
      bumpRev();
      await refreshLines(saleId);
    } catch (error) {
      setMessage(t(errorCodeKey(error)));
    }
  }, [bumpRev, nextRev, noteDraft, refreshLines, sale, saleId, setMessage, source]);

  const voidSale = useCallback(async () => {
    if (!saleId || !sale) return;
    try {
      await source.voidSale({ saleId, baseRev: nextRev(), reason: 'mistake' });
      await reload(null);
    } catch (error) {
      setMessage(t(errorCodeKey(error)));
    }
  }, [nextRev, reload, sale, saleId, setMessage, source]);

  /**
   * الإتمام. `close` بيتنفذ قبل عرض أي رسالة: الورقة كانت بتغطي رسالة الخطأ
   * (حرج-8). النجاح بيرجّع `saleId` والورقة اللي بتنادي بتقرر تعمل إيه.
   */
  const finalize = useCallback(
    async (values: { paidCash: number; customer: CustomerRow | null }, close: () => void) => {
      if (!sale) return;
      setBusy(true);
      try {
        await source.finalize({
          saleId: sale.id,
          baseRev: nextRev(),
          paidCash: values.paidCash,
          customer: values.customer,
        });
        close();
        onFinished?.(sale.id);
        await reload(null);
        return sale.id;
      } catch (error) {
        close();
        setMessage(t(errorCodeKey(error)));
        return null;
      } finally {
        setBusy(false);
      }
    },
    [nextRev, onFinished, reload, sale, setBusy, setMessage, source],
  );

  return { create, remove, undoLine, saveNote, voidSale, finalize };
}
