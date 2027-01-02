/**
 * أفعال خانة الإدخال في شاشة البيع: «إضافة للفاتورة»، وخطوة الكمية بـ−/+،
 * و«+1 ذبح». مقسومة من `SaleScreen` عشان الملف يفضل تحت حد الـ300 سطر،
 * والسلوك زي ما هو بالحرف.
 */
import { useCallback, type Dispatch, type SetStateAction } from 'react';
import type { ProductRow } from '../../data/repos/products';
import type { Unit } from '../../domain/sale';
import { t } from '../../i18n/ar';
import { qtyForAdd } from './sale-add-qty';
import { stepQty } from './qty-input';

export interface SaleEntryInput {
  /** فيه فاتورة مفتوحة معروضة على الشاشة. */
  saleOpen: boolean;
  selected: ProductRow | null;
  qtyText: string;
  setQtyText: Dispatch<SetStateAction<string>>;
  setMessage: (text: string | null) => void;
  addLine: (product: ProductRow, qty: number) => Promise<void>;
  busy: boolean;
  locked: boolean;
  headProduct: ProductRow | null;
}

export function useSaleEntry(input: SaleEntryInput) {
  const {
    saleOpen,
    selected,
    qtyText,
    setQtyText,
    setMessage,
    addLine,
    busy,
    locked,
    headProduct,
  } = input;

  const add = useCallback(async () => {
    if (!saleOpen || !selected) return;
    const picked = qtyForAdd('weight', qtyText, selected.unit as Unit, selected.price);
    if (!picked.ok) {
      setMessage(t(picked.error));
      return;
    }
    await addLine(selected, picked.qty);
    setQtyText('');
  }, [addLine, qtyText, saleOpen, selected, setMessage, setQtyText]);

  // −/+ في خانة الكمية: خطوة واحدة على النص اللي الكاشير كتبه (أو لمسه).
  const step = useCallback(
    (delta: number) => {
      setQtyText((current) => stepQty(current, delta, selected?.unit ?? 'kg'));
    },
    [selected, setQtyText],
  );

  // +1 ذبح: الصنف الجاهز بيتضاف بكمية 1 على طول بدل ما يتحدد ويستنى «إضافة».
  const addHead = useCallback(async () => {
    if (!headProduct || locked || busy) return;
    await addLine(headProduct, 1);
  }, [addLine, busy, headProduct, locked]);

  return { add, step, addHead };
}
