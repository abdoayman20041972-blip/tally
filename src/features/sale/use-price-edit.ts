/**
 * ورقة تعديل سعر الصنف من شاشة البيع (2 يناير 2027).
 *
 * المستخدم طلب يقدر يعدّل السعر من غير ما يخرج من شاشة البيع، وكل أصنافه كانت
 * بسعر صفر فالسطر ما كانش بيتضاف. الورقة نفسها هي بتاعة شاشة الأصناف، والكتابة
 * `set_prices` من مصدر الشاشة — فمفيش مسار تاني للسعر.
 *
 * مقسوم من `SaleScreen` عشان الملف يفضل تحت حد الـ300 سطر.
 */
import { useCallback, useState, type Dispatch, type SetStateAction } from 'react';
import type { ProductRow } from '../../data/repos/products';
import type { SaleSource } from './sale-source';
import type { PriceEditSheetProps } from '../prices/PriceEditSheet';

export interface SalePriceEdit {
  /** فتح الورقة على الصنف المختار (من خانة السعر أو من رسالة «السعر صفر»). */
  open: (product: ProductRow | null) => void;
  sheet: PriceEditSheetProps;
}

export function usePriceEdit(input: {
  source: SaleSource;
  saleId: string | null;
  reload: (id: string | null) => Promise<void>;
  setSelected: Dispatch<SetStateAction<ProductRow | null>>;
}): SalePriceEdit {
  const { source, saleId, reload, setSelected } = input;
  const [product, setProduct] = useState<ProductRow | null>(null);

  const open = useCallback((next: ProductRow | null) => setProduct(next), []);
  const close = useCallback(() => setProduct(null), []);

  const onSaved = useCallback(
    (productId: string, price: number) => {
      // السطر الجاي بيتاخد بسعره الجديد؛ الأسطر اللي اتضافت خلاص سعرها اتخزن
      // في لقطتها ومش بيتغيّر.
      setSelected((current) =>
        current && current.id === productId ? { ...current, price } : current,
      );
      void reload(saleId);
    },
    [reload, saleId, setSelected],
  );

  return {
    open,
    sheet: { product, save: source.savePrice, onClose: close, onSaved },
  };
}
