/**
 * شاشة البيع (المرحلة 3، بند 6): الحالة والكتابة، والتكوين من الخطة.
 *
 * على 1280: عمود إدخال + عمود فاتورة. على 390: نفس العمودين متراكمين، وشريط
 * ملخص ثابت تحت بيفتح ورقة فيها الأسطر والملاحظة والدفع.
 *
 * الحساب في `domain/sale.ts`، والكتابة من `sale-source` (بوابة الكتابة)،
 * والعرض في `SaleEntryColumn` و`SaleInvoiceColumn`.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { ErrorState } from '../../ui/ErrorState';
import { Loading } from '../../ui/Loading';
import {
  EMPTY_NUMPAD,
  press,
  reset,
  type NumpadKey,
  type NumpadState,
} from '../../ui/numpad-state';
import { t } from '../../i18n/ar';
import type { Unit } from '../../domain/sale';
import { SalePayment } from './SalePayment';
import { SaleCustomerPicker } from './SaleCustomerPicker';
import { SaleReceipt, type ReceiptData } from './SaleReceipt';
import { useSaleData } from './useSaleData';
import { SaleEntryColumn, type SaleMode } from './SaleEntryColumn';
import { SaleInvoiceColumn } from './SaleInvoiceColumn';
import { SaleTabs } from './SaleTabs';
import { SaleMobileBar } from './SaleMobileBar';
import type { SaleSource } from './sale-source';
import type { ProductRow } from '../../data/repos/products';
import { hasSaleDevice } from '../../data/repos/device';
import { qtyForAdd } from './sale-add-qty';
import { useSaleRev } from './use-sale-rev';
import { useSaleActions } from './use-sale-actions';
import { useUndoLine } from './use-undo-line';
import { useAddLine } from './use-add-line';

export interface SaleScreenProps {
  source: SaleSource;
  onFinished?: (saleId: string) => void;
}

export function SaleScreen({ source, onFinished }: SaleScreenProps) {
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

  // حالة الشاشة المحلية: الوضع، لوحة الأرقام، الصنف، الرسالة، الأوراق.
  const [mode, setMode] = useState<SaleMode>('weight');
  const [numpad, setNumpad] = useState<NumpadState>(EMPTY_NUMPAD);
  const [selected, setSelected] = useState<ProductRow | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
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

  const handleAdd = useCallback(async () => {
    if (!sale || !selected) return;
    const picked = qtyForAdd(mode, numpad.text, selected.unit as Unit, selected.price);
    if (!picked.ok) {
      setMessage(t(picked.error));
      return;
    }
    await addLine(selected, picked.qty);
    setNumpad(reset());
  }, [addLine, mode, numpad.text, sale, selected, setMessage]);

  // +1 ذبح: الصنف الجاهز بيتضاف بكمية 1 على طول بدل ما يتحدد ويستنى لوحة الأرقام.
  const handleAddHead = useCallback(async () => {
    if (!headProduct || locked || busy) return;
    await addLine(headProduct, 1);
  }, [addLine, busy, headProduct, locked]);

  // جهاز بلا كود بيع: الطريق الوحيد إن المستخدم يسجّل جهازه، مش رسالة خطأ عند
  // أول سطر. السبب في `hasSaleDevice`.
  if (!hasSaleDevice()) {
    return (
      <section className="card">
        <h1 className="card__title">{t('deviceTitle')}</h1>
        <Link className="btn btn--primary" to="/device">
          {t('deviceSave')}
        </Link>
      </section>
    );
  }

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
            onSelect={setSelected}
            mode={mode}
            onMode={setMode}
            numpad={numpad}
            onPress={(key: NumpadKey) => setNumpad((state) => press(state, key))}
            onAdd={() => void handleAdd()}
            busy={busy}
            locked={locked}
            headProduct={headProduct}
            onAddHead={() => void handleAddHead()}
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
            total={total}
            onVoid={() => void actions.voidSale()}
            onPay={() => setPayOpen(true)}
          />
        </div>
      )}

      <SaleMobileBar
        count={liveLines.length}
        total={total}
        open={sheetOpen}
        onOpen={() => setSheetOpen(true)}
        onClose={() => setSheetOpen(false)}
        lines={liveLines}
        note={noteDraft}
        onNote={setNoteDraft}
        onSaveNote={() => void actions.saveNote()}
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
                setSheetOpen(false);
              },
            );
            if (done && snapshot) setReceipt(snapshot);
          }}
        />
      ) : null}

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
