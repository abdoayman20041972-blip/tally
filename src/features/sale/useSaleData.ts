/**
 * بيانات شاشة البيع (المرحلة 3، بند 6): الفواتير المفتوحة، الفاتورة الحالية
 * وأسطرها، الأصناف، والعملاء — مع إعادة القراءة بعد كل عملية.
 *
 * مقسوم من `SaleScreen` حسب المسؤولية (قاعدة الـ300 سطر): الحالة والقراءة هنا،
 * والتفاعل والكتابة في الشاشة.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { watchSyncChanges } from '../../data/repos/sync-watch';
import { watchReviewQueue } from '../../data/repos/review-queue';
import { lastRejectReason } from '../../data/repos/pending-ops';
import { saleTotals } from '../../domain/sale';
import type { CustomerRow } from '../../domain/customers';
import type { PendingCustomer } from '../../data/repos/customers';
import type { SaleLineRow, SaleRow } from '../../data/repos/sales';
import type { ProductRow } from '../../data/repos/products';
import type { SaleSource } from './sale-source';

export type SaleDataStatus = 'loading' | 'ready' | 'error';

export function useSaleData(source: SaleSource) {
  const [status, setStatus] = useState<SaleDataStatus>('loading');
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [openSales, setOpenSales] = useState<SaleRow[]>([]);
  const [underReview, setUnderReview] = useState<string[]>([]);
  // لسه ما قُرأناش قايمة المراجعة؟ الفاتورة تتعامل مقفولة لحد ما نعرف — القفل
  // كان بيسقط بين مرات reload فيبقى الإتمام متاح لفاتورة مستنية قرار (ع-6).
  const [reviewLoaded, setReviewLoaded] = useState(false);
  const [saleId, setSaleId] = useState<string | null>(null);
  const [sale, setSale] = useState<SaleRow | null>(null);
  const [lines, setLines] = useState<SaleLineRow[]>([]);
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  // سبب آخر رفض من السيرفر على الفاتورة دي — بيتعرض للمستخدم بنص واضح.
  const [rejectReason, setRejectReason] = useState<string | null>(null);
  const [pendingCustomers, setPendingCustomers] = useState<PendingCustomer[]>([]);

  // جيل القراءة: كل قراءة بتاخد رقمًا، والرد اللي مش بتاع آخر جيل بيتجاهل
  // (تبديل تبويب سريع كان بيعرض أسطر التبويب الأول جوه الثاني — عالي-6).
  const genRef = useRef(0);
  const saleIdRef = useRef<string | null>(null);

  const reload = useCallback(
    async (targetId: string | null) => {
      const gen = ++genRef.current;
      const [productRows, open, review, customerRows, pendingRows] = await Promise.all([
        source.listProducts(),
        source.listOpen(),
        source.listUnderReview(),
        source.customers(),
        source.pendingCustomers(),
      ]);
      setProducts(productRows);
      setOpenSales(open);
      setUnderReview(review);
      setReviewLoaded(true);
      setCustomers(customerRows);
      setPendingCustomers(pendingRows);
      const id = targetId ?? open[0]?.id ?? null;
      setSaleId(id);
      saleIdRef.current = id;
      if (id) {
        const [row, lineRows] = await Promise.all([source.get(id), source.lines(id)]);
        if (gen !== genRef.current) return;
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
      const gen = ++genRef.current;
      const [row, lineRows] = await Promise.all([source.get(id), source.lines(id)]);
      // رد قديم (تبديل فاتورة، أو قراءة أقدم وصلت بعد أحدث) ما يكتبش فوق الحالة.
      if (gen !== genRef.current || id !== saleIdRef.current) return;
      setSale(row);
      setLines(lineRows);
      // سبب الرفض قراءة ثانوية: ما تستناش الأسطر تظهر ولا تسيب الشاشة `busy`.
      // لو فشلت، السطر بيتحدّث عادي والسبب يبقى غير معروف — مش العكس.
      lastRejectReason(id)
        .then((reason) => {
          if (gen === genRef.current && id === saleIdRef.current) setRejectReason(reason);
        })
        .catch(() => {
          if (gen === genRef.current && id === saleIdRef.current) setRejectReason(null);
        });
    },
    [source],
  );

  /**
   * تبديل التبويب: `saleIdRef` بيتحدّث مع `saleId` في نفس اللحظة.
   *
   * قبل كده `onPick` كان بيحدّث الحالة بس، و`refreshLines` بيرفض أي رد معرّفه
   * مش `saleIdRef` — فالشاشة كانت بتفضل على أسطر الفاتورة القديمة والكتابة
   * بتروح للفاتورة الجديدة (مراجعة ميوز جولة 11، حرج).
   */
  const pickSale = useCallback(
    (id: string) => {
      saleIdRef.current = id;
      setSaleId(id);
      void refreshLines(id);
    },
    [refreshLines],
  );

  // المزامنة والمراجعة: صف بيوصل من السيرفر (فاتورة اتقفلت، قرار اتحسم، عملية
  // اترفضت) لازم يظهر من غير ما المستخدم يقفل الشاشة ويفتحها (عالي-6).
  useEffect(() => {
    const off = watchSyncChanges(() => void reload(saleIdRef.current));
    const offReview = watchReviewQueue(() => void reload(saleIdRef.current));
    return () => {
      off();
      offReview();
    };
  }, [reload]);

  // المشتقات اللي الشاشة بتعرضها: السطور غير المشالة، الإجمالي، قفل المراجعة،
  // وصنف الذبح (زر +1 ذبح بيظهر لو فيه صنف head نشط).
  const liveLines = useMemo(() => lines.filter((line) => line.removed_at === null), [lines]);
  const total = useMemo(
    () =>
      saleTotals(
        lines.map((line) => ({
          lineId: line.id,
          unit: line.unit,
          qty: line.qty,
          price: line.price_snapshot,
          removed: line.removed_at !== null,
        })),
      ),
    [lines],
  );
  const locked = saleId !== null && (!reviewLoaded || underReview.includes(saleId));
  const headProduct = products.find((product) => product.unit === 'head') ?? null;

  return {
    status,
    products,
    openSales,
    underReview,
    reviewLoaded,
    customers,
    pendingCustomers,
    saleId,
    sale,
    lines,
    setSaleId,
    pickSale,
    setSale,
    setLines,
    setStatus,
    reload,
    refreshLines,
    liveLines,
    total,
    locked,
    headProduct,
    rejectReason,
  };
}
