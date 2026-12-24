/**
 * بيانات شاشة البيع (المرحلة 3، بند 6): الفواتير المفتوحة، الفاتورة الحالية
 * وأسطرها، الأصناف، والعملاء — مع إعادة القراءة بعد كل عملية.
 *
 * مقسوم من `SaleScreen` حسب المسؤولية (قاعدة الـ300 سطر): الحالة والقراءة هنا،
 * والتفاعل والكتابة في الشاشة.
 */
import { useCallback, useEffect, useState } from 'react';
import type { CustomerRow } from '../../domain/customers';
import type { SaleLineRow, SaleRow } from '../../data/repos/sales';
import type { ProductRow } from '../../data/repos/products';
import type { SaleSource } from './sale-source';

export type SaleDataStatus = 'loading' | 'ready' | 'error';

export function useSaleData(source: SaleSource) {
  const [status, setStatus] = useState<SaleDataStatus>('loading');
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [openSales, setOpenSales] = useState<SaleRow[]>([]);
  const [underReview, setUnderReview] = useState<string[]>([]);
  const [saleId, setSaleId] = useState<string | null>(null);
  const [sale, setSale] = useState<SaleRow | null>(null);
  const [lines, setLines] = useState<SaleLineRow[]>([]);
  const [customers, setCustomers] = useState<CustomerRow[]>([]);

  const reload = useCallback(
    async (targetId: string | null) => {
      const [productRows, open, review, customerRows] = await Promise.all([
        source.listProducts(),
        source.listOpen(),
        source.listUnderReview(),
        source.customers(),
      ]);
      setProducts(productRows);
      setOpenSales(open);
      setUnderReview(review);
      setCustomers(customerRows);
      const id = targetId ?? open[0]?.id ?? null;
      setSaleId(id);
      if (id) {
        const [row, lineRows] = await Promise.all([source.get(id), source.lines(id)]);
        setSale(row);
        setLines(lineRows);
      } else {
        setSale(null);
        setLines([]);
      }
    },
    [source],
  );

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        await reload(null);
        if (alive) setStatus('ready');
      } catch {
        if (alive) setStatus('error');
      }
    })();
    return () => {
      alive = false;
    };
  }, [reload]);

  const refreshLines = useCallback(
    async (id: string) => {
      const [row, lineRows] = await Promise.all([source.get(id), source.lines(id)]);
      setSale(row);
      setLines(lineRows);
    },
    [source],
  );

  return {
    status,
    products,
    openSales,
    underReview,
    customers,
    saleId,
    sale,
    lines,
    setSaleId,
    setSale,
    setLines,
    setStatus,
    reload,
    refreshLines,
  };
}
