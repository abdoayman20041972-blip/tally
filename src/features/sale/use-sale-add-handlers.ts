/**
 * أزرار الإضافة في `SaleScreen`: «أضف» بلوحة الأرقام، و«+1» للصنف الجاهز.
 * منطق التحويل نفسه في `qtyForAdd`؛ الهوك بيوصّل النتيجة بـ`addLine` بس.
 */
import { useCallback } from 'react';
import type { NumpadState } from '../../ui/numpad-state';
import { reset } from '../../ui/numpad-state';
import type { Unit } from '../../domain/sale';
import type { ProductRow } from '../../data/repos/products';
import { qtyForAdd } from './sale-add-qty';
import type { SaleMode } from './SaleEntryColumn';

export interface AddHandlersInput {
  mode: SaleMode;
  numpad: NumpadState;
  saleId: string | null;
  selected: ProductRow | null;
  headProduct: ProductRow | null;
  locked: boolean;
  busy: boolean;
  addLine: (product: ProductRow, qty: number) => Promise<void>;
  setMessage: (message: string) => void;
  setNumpad: (state: NumpadState) => void;
  text: (key: never) => string;
}

export function useSaleAddHandlers(input: AddHandlersInput) {
  const { mode, numpad, saleId, selected, headProduct, locked, busy, addLine, setMessage } = input;
  const { setNumpad, text } = input;

  const handleAdd = useCallback(async () => {
    if (!saleId || !selected) return;
    const picked = qtyForAdd(mode, numpad.text, selected.unit as Unit, selected.price);
    if (!picked.ok) {
      setMessage(text(picked.error as never));
      return;
    }
    await addLine(selected, picked.qty);
    setNumpad(reset());
  }, [addLine, mode, numpad.text, saleId, selected, setMessage, setNumpad, text]);

  const handleAddHead = useCallback(async () => {
    if (!headProduct || locked || busy) return;
    await addLine(headProduct, 1);
  }, [addLine, busy, headProduct, locked]);

  return { handleAdd, handleAddHead };
}
