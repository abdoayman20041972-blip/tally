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
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { ErrorState } from '../../ui/ErrorState';
import { Loading } from '../../ui/Loading';
import { t } from '../../i18n/ar';
import { PriceEditSheet } from '../prices/PriceEditSheet';
import { SalePayment } from './SalePayment';
import { SaleCustomerPicker } from './SaleCustomerPicker';
import { SaleReceipt, type ReceiptData } from './SaleReceipt';
import { useSaleData } from './useSaleData';
import { SaleEntryColumn } from './SaleEntryColumn';
import { SaleInvoiceColumn } from './SaleInvoiceColumn';
import { SaleTabs } from './SaleTabs';
import { SaleBar } from './SaleBar';
import { useHideOnScrollDown } from './use-scroll-hide';
import type { SaleSource } from './sale-source';
import type { ProductRow } from '../../data/repos/products';
import { useBlockedReason } from './use-blocked-reason';
import { receiptDateLabel, receiptDayNumber } from '../../domain/receipt-display';
import { sanitizeQtyText } from './qty-input';
import { useSaleRev } from './use-sale-rev';
import { useSaleActions } from './use-sale-actions';
import { useUndoLine } from './use-undo-line';
import { useAddLine } from './use-add-line';
import { useSaleEntry } from './use-sale-entry';
import { usePriceEdit } from './use-price-edit';

export interface SaleScreenProps {
  source: SaleSource;
  onFinished?: (saleId: string) => void;
  /** تعديل السعر من الشاشة محكوم بصلاحية `daily_prices` زي شاشة الأسعار. */
  canEditPrice?: boolean;
}

export function SaleScreen({ source, onFinished, canEditPrice = true }: SaleScreenProps) {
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
    rejectReason,
  } = data;

  // حالة الشاشة المحلية: الوضع، نص الكمية، الصنف، الرسالة، الأوراق.
  const [qtyText, setQtyText] = useState('');
  const [selected, setSelected] = useState<ProductRow | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  // شريط الإجمالي يختفي مع النزول ويرجع مع الطلوع (2 يناير 2027).
  const barHidden = useHideOnScrollDown();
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

  // العميل المربوط بالفاتورة المفتوحة (لو فيه): عمود الفاتورة بيعرض اسمه.
  const customer = customers.find((row) => row.id === sale?.customer_id) ?? null;
  // «فاتورة 1»: رقم اليوم من غير أصفار، والعرض بس — الرقم المخزّن ما بيتغيّرش.
  const invoiceNo = sale ? receiptDayNumber(sale.day_seq, sale.receipt_no) : null;
  const invoiceDate = receiptDateLabel(sale?.opened_date ?? null);

  const blocked = useBlockedReason(selected, rejectReason);
  // ورقة السعر: بتتفتح من خانة السعر أو من رسالة «السعر صفر»، والشاشة تفضل زي
  // ما هي تحتها (طلب المستخدم، 2 يناير 2027).
  const priceEdit = usePriceEdit({ source, saleId, reload, setSelected });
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

  // أفعال خانة الإدخال (إضافة، خطوة كمية، +1 ذبح) في `useSaleEntry`.
  const entry = useSaleEntry({
    saleOpen: sale !== null,
    selected,
    qtyText,
    setQtyText,
    setMessage,
    addLine,
    busy,
    locked,
    headProduct,
  });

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

      {/* العميل اختياري وتحت «+ فاتورة» مباشرة: من غير اختيار الفاتورة تكمّل عادي. */}
      {saleId ? (
        <button
          type="button"
          className="sale__customer"
          onClick={() => setPickOpen(true)}
          disabled={busy || locked}
        >
          <span className="sale__customer-name">
            {customer ? customer.name : t('saleNoCustomer')}
          </span>
          <span className="sale__customer-hint">{t('salePickCustomer')}</span>
        </button>
      ) : null}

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
            onSelect={setSelected}
            qtyText={qtyText}
            onQtyText={(text) => setQtyText(sanitizeQtyText(text))}
            onStep={entry.step}
            onAdd={() => void entry.add()}
            busy={busy}
            locked={locked}
            headProduct={headProduct}
            onAddHead={() => void entry.addHead()}
            invoiceNo={invoiceNo}
            rejectText={blocked.text}
            onFixPrice={blocked.noPrice ? () => priceEdit.open(selected) : null}
            onEditPrice={canEditPrice ? () => priceEdit.open(selected) : null}
          />
          <SaleInvoiceColumn
            lines={liveLines}
            invoiceNo={invoiceNo}
            invoiceDate={invoiceDate}
            invoiceRef={sale?.receipt_no ?? ''}
            locked={locked}
            busy={busy}
            undo={undo}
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
        hidden={barHidden}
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
          onCreateCustomer={actions.createCustomer}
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

      <PriceEditSheet {...priceEdit.sheet} />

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
