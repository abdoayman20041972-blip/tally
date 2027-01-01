/**
 * شاشة البيع (المرحلة 3، بند 6): الحالة والكتابة، والتكوين من الخطة.
 *
 * الاتجاه 1 (1 يناير 2027): كارت إدخال واحد بسطر واحد (صنف بقايمة، كمية بـ−/+،
 * سعر، إضافة للفاتورة)، وكارت فاتورة، وشريط سفلي ثابت فيه الإجمالي والإتمام —
 * على 390 و1280. نفس العمليات ونفس الكتابة، بس الشاشة أبسط.
 *
 * الحساب في `domain/sale.ts`، والكتابة من `sale-source` (بوابة الكتابة)،
 * والعرض في `SaleEntryColumn` و`SaleInvoiceColumn` و`SaleBar`.
 */
import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { ErrorState } from '../../ui/ErrorState';
import { Loading } from '../../ui/Loading';
import { t } from '../../i18n/ar';
import type { Unit } from '../../domain/sale';
import { SalePayment } from './SalePayment';
import { SaleCustomerPicker } from './SaleCustomerPicker';
import { SaleReceipt, type ReceiptData } from './SaleReceipt';
import { useSaleData } from './useSaleData';
import { SaleEntryColumn, type SaleMode } from './SaleEntryColumn';
import { SaleInvoiceColumn } from './SaleInvoiceColumn';
import { SaleTabs } from './SaleTabs';
import { receiptSeq } from './receipt-label';
import { SaleBar } from './SaleBar';
import type { SaleSource } from './sale-source';
import { qtyForAdd } from './sale-add-qty';
import { parseMoneyInput } from '../../domain/amount-input';
import { sanitizeQtyText, stepQty } from './qty-input';
import { useSaleRev } from './use-sale-rev';
import { useSaleActions } from './use-sale-actions';
import { useUndoLine } from './use-undo-line';
import { useAddLine } from './use-add-line';
import { useAddFreeLine } from './use-add-free-line';
import { useFreeItemSheet } from './use-free-item-sheet';
import { SaleFreeItemOverlay } from './SaleFreeItemOverlay';

export interface SaleScreenProps {
  source: SaleSource;
  onFinished?: (saleId: string) => void;
  /** تعديل سعر الصنف من الشاشة: لازم `daily_prices` (المالك دايمًا). */
  canEditPrice?: boolean;
}

export function SaleScreen({ source, onFinished, canEditPrice = false }: SaleScreenProps) {
  const data = useSaleData(source);
  const {
    status,
    products,
    openSales,
    customers,
    pendingCustomers,
    saleId,
    sale,
    pickSale,
    setStatus,
    reload,
    refreshLines,
    liveLines,
    total,
    locked,
    headProduct,
  } = data;

  // حالة الشاشة المحلية: الوضع، نص الكمية، الصنف، الرسالة، الأوراق.
  const [mode, setMode] = useState<SaleMode>('weight');
  const [qtyText, setQtyText] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [priceText, setPriceText] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const location = useLocation();
  const { undo, show: showUndo, clear: clearUndo } = useUndoLine(saleId);

  // رسالة الاستلام جاية مع التنقّل من شاشة الفواتير (مرة واحدة).
  useEffect(() => {
    const taken = (location.state as { takenOver?: string } | null)?.takenOver;
    if (taken) setMessage(`${t('saleTakenOver')} ${taken}`);
  }, [location.state]);

  // الملاحظة بتتبع الفاتورة المعروضة (تبديل تبويب أو إعادة قراءة).
  useEffect(() => setNoteDraft(sale?.note ?? ''), [sale?.id, sale?.note]);

  // الصنف المختار بيتقرا من القايمة نفسها، فبعد تعديل السعر السطر الجديد بياخد السعر الجديد.
  const selected = products.find((product) => product.id === selectedId) ?? null;

  // خانة السعر بتتبع الصنف المختار وسعره الحالي (بعد الحفظ السعر بيتحدّث).
  useEffect(() => {
    const row = products.find((product) => product.id === selectedId);
    setPriceText(row ? String(row.price / 100) : '');
  }, [products, selectedId]);
  // سعر مختلف عن سعر الكتالوج = زر «إضافة السعر» بيظهر.
  const parsedPrice = parseMoneyInput(priceText);
  const priceDirty =
    canEditPrice && selected !== null && parsedPrice.ok && parsedPrice.piastres !== selected.price;
  // العميل المربوط بالفاتورة المفتوحة (لو فيه): عمود الفاتورة بيعرض اسمه.
  const customer = customers.find((row) => row.id === sale?.customer_id) ?? null;
  // الفاتورة المعروضة: رقمها بيتعرض جنب الكمية جوه كارت الإدخال (بدل ذهب الشرائح).
  const currentInvoice = sale ? { no: receiptSeq(sale.receipt_no), full: sale.receipt_no } : null;
  const { nextRev, bumpRev } = useSaleRev(sale);

  const addLine = useAddLine({
    source,
    saleId,
    nextRev,
    bumpRev,
    refreshLines,
    setBusy,
    setMessage,
  });

  // الصنف الحرّ (0094): نفس مسار الإضافة بالاسم بدل الصنف، وورقته في هوك لوحده.
  const addFree = useAddFreeLine({
    source,
    saleId,
    nextRev,
    bumpRev,
    refreshLines,
    setBusy,
    setMessage,
  });
  const free = useFreeItemSheet(source);

  // الكتابة كلها في `useSaleActions`؛ الشاشة بتعرض وبتوصّل الأزرار بس.
  const actions = useSaleActions({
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
  });

  const handleAdd = useCallback(async () => {
    if (!sale || !selected) return;
    const picked = qtyForAdd(mode, qtyText, selected.unit as Unit, selected.price);
    if (!picked.ok) {
      setMessage(t(picked.error));
      return;
    }
    await addLine(selected, picked.qty);
    setQtyText('');
  }, [addLine, mode, qtyText, sale, selected, setMessage]);

  // −/+ في خانة الكمية: خطوة واحدة على النص اللي الكاشير كتبه (أو لمسه).
  const handleStep = useCallback(
    (delta: number) => {
      setQtyText((current) => stepQty(current, delta, selected?.unit ?? 'kg'));
    },
    [selected],
  );

  // +1 ذبح: الصنف الجاهز بيتضاف بكمية 1 على طول بدل ما يتحدد ويستنى «إضافة».
  const handleAddHead = useCallback(async () => {
    if (!headProduct || locked || busy) return;
    await addLine(headProduct, 1);
  }, [addLine, busy, headProduct, locked]);

  if (status === 'loading') return <Loading rows={4} />;
  if (status === 'error') {
    return (
      <ErrorState
        title={t('saleTitle')}
        hint={t('saleErrorHint')}
        onRetry={() => {
          setStatus('loading');
          void reload(null).then(() => setStatus('ready'));
        }}
      />
    );
  }

  return (
    <div className="sale">
      <header className="sale__top">
        <h1 className="sale__title">{t('saleTitle')}</h1>
        <Button variant="secondary" onClick={() => void actions.create()} loading={busy}>
          {t('saleNewSale')}
        </Button>
      </header>

      <SaleTabs sales={openSales} activeId={saleId} onPick={pickSale} />

      {message || locked ? (
        <p className="sale__message" role="status">
          {message ?? t('saleUnderReview')}
        </p>
      ) : null}

      {!saleId ? (
        <EmptyState title={t('saleEmptyTitle')} hint={t('saleEmptyHint')} />
      ) : (
        <div className="sale__body">
          <SaleEntryColumn
            products={products}
            selected={selected}
            onSelect={(product) => setSelectedId(product.id)}
            mode={mode}
            onMode={setMode}
            qtyText={qtyText}
            onQtyText={(text) => setQtyText(sanitizeQtyText(text))}
            onStep={handleStep}
            onAdd={() => void handleAdd()}
            busy={busy}
            locked={locked}
            headProduct={headProduct}
            onAddHead={() => void handleAddHead()}
            onOpenFree={() => free.setOpen(true)}
            currentInvoice={currentInvoice}
            canEditPrice={canEditPrice}
            priceText={priceText}
            onPriceText={setPriceText}
            priceDirty={priceDirty}
            onSavePrice={() => {
              if (!selected || !parsedPrice.ok) return;
              void actions.savePrice(selected.id, parsedPrice.piastres, selected.price);
            }}
          />
          <SaleInvoiceColumn
            lines={liveLines}
            locked={locked}
            busy={busy}
            undo={undo}
            customer={customer}
            onPickCustomer={() => setPickOpen(true)}
            onRemove={(line) => void actions.remove(line)}
            onUndo={() => void actions.undoLine()}
            note={noteDraft}
            onNote={setNoteDraft}
            onSaveNote={() => void actions.saveNote()}
            onVoid={() => void actions.voidSale()}
          />
        </div>
      )}

      <SaleBar
        count={liveLines.length}
        total={total}
        busy={busy}
        onPay={() => setPayOpen(true)}
        locked={locked}
      />

      {sale ? (
        <SalePayment
          open={payOpen}
          sale={sale}
          total={total}
          customers={customers}
          onClose={() => setPayOpen(false)}
          onConfirm={async (input) => {
            // الإيصال بيتبنى من حالة الشاشة قبل الإتمام: الفاتورة بتخرج من
            // المفتوح بعده، والقراءة بعدها مش مضمونة.
            const snapshot: ReceiptData | null = sale
              ? {
                  receiptNo: sale.receipt_no,
                  at: new Date(),
                  lines: liveLines,
                  total,
                  paid: input.paidCash,
                  customerName: input.customer?.name ?? customer?.name ?? null,
                }
              : null;
            // الورقة بتتقفل الأول: الرسالة كانت بتختفي وراها (حرج-8).
            const done = await actions.finalize(
              { paidCash: input.paidCash, customer: input.customer },
              () => {
                setPayOpen(false);
              },
            );
            if (done && snapshot) setReceipt(snapshot);
          }}
        />
      ) : null}

      <SaleFreeItemOverlay sheet={free} busy={busy} addFree={addFree} />

      <SaleCustomerPicker
        open={pickOpen}
        customers={customers}
        pending={pendingCustomers}
        currentId={sale?.customer_id ?? null}
        busy={busy}
        onClose={() => setPickOpen(false)}
        onPick={(customerId) => {
          setPickOpen(false);
          void actions.attachCustomer(customerId);
        }}
        onCreate={actions.createCustomer}
      />

      <SaleReceipt
        receipt={receipt}
        onClose={() => setReceipt(null)}
        onNewSale={() => {
          setReceipt(null);
          void actions.create();
        }}
      />
    </div>
  );
}
