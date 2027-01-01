/**
 * مسودات سطر البيع في `SaleScreen`: نص الكمية، ومسودة سعر الصنف.
 *
 * الحساب النقي في `qty-input.ts` و`amount-input.ts`، والهوك ده بيحفظ الحالة
 * اللي الشاشة بتعرضها ويرجّعها: الكمية اللي الكاشير كتبها أو زوّدها بـ−/+،
 * والسعر اللي بيتغير لما الصنف يتغيّر أو سعره في الكتالوج يتحدّث.
 */
import { useCallback, useEffect, useState } from 'react';
import { parseMoneyInput } from '../../domain/amount-input';
import type { ProductRow } from '../../data/repos/products';
import { sanitizeQtyText, stepQty } from './qty-input';

export interface SaleDraft {
  qtyText: string;
  setQty: (text: string) => void;
  stepQty: (delta: number) => void;
  clearQty: () => void;
  priceText: string;
  setPriceText: (text: string) => void;
  /** السعر المكتوب مختلف عن سعر الكتالوج = زر «إضافة السعر» بيظهر. */
  priceDirty: boolean;
  savePrice: () => void;
}

export interface SaleDraftInput {
  selected: ProductRow | null;
  canEditPrice: boolean;
  onSavePrice: (productId: string, price: number, basePrice: number) => void;
}

export function useSaleDraft({ selected, canEditPrice, onSavePrice }: SaleDraftInput): SaleDraft {
  const [qtyText, setQtyText] = useState('');
  const [priceText, setPriceText] = useState('');
  const productId = selected?.id ?? null;
  const price = selected?.price ?? null;
  const unit = selected?.unit ?? 'kg';

  // مسودة السعر بتتبع الصنف وسعره الحالي: بعد الحفظ السعر في الكتالوج بيتحدّث.
  useEffect(() => {
    setPriceText(price === null ? '' : String(price / 100));
  }, [productId, price]);

  const parsed = parseMoneyInput(priceText);
  const priceDirty = canEditPrice && price !== null && parsed.ok && parsed.piastres !== price;

  const step = useCallback(
    (delta: number) => setQtyText((current) => stepQty(current, delta, unit)),
    [unit],
  );

  const savePrice = useCallback(() => {
    if (productId === null || price === null || !parsed.ok) return;
    onSavePrice(productId, parsed.piastres, price);
  }, [onSavePrice, parsed, price, productId]);

  return {
    qtyText,
    setQty: (text: string) => setQtyText(sanitizeQtyText(text)),
    stepQty: step,
    clearQty: () => setQtyText(''),
    priceText,
    setPriceText,
    priceDirty,
    savePrice,
  };
}
