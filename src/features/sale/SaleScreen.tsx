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
import { useLocation } from 'react-router-dom';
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
import { useSaleData } from './useSaleData';
import { SaleEntryColumn, type SaleMode } from './SaleEntryColumn';
import { SaleInvoiceColumn } from './SaleInvoiceColumn';
import { SaleTabs } from './SaleTabs';
import { SaleMobileBar } from './SaleMobileBar';
import type { SaleSource } from './sale-source';
import type { SaleLineRow } from '../../data/repos/sales';
import type { ProductRow } from '../../data/repos/products';
import { errorCodeKey } from './sale-errors';
import { qtyForAdd } from './sale-add-qty';
import { useSaleRev } from './use-sale-rev';
import { useUndoLine } from './use-undo-line';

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
    saleId,
    sale,
    setSaleId,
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
  const location = useLocation();
  const { undo, show: showUndo, clear: clearUndo } = useUndoLine(saleId);

  // رسالة الاستلام جاية مع التنقّل من شاشة الفواتير (مرة واحدة).
  useEffect(() => {
    const taken = (location.state as { takenOver?: string } | null)?.takenOver;
    if (taken) setMessage(`${t('saleTakenOver')} ${taken}`);
  }, [location.state]);

  // الملاحظة بتتبع الفاتورة المعروضة (تبديل تبويب أو إعادة قراءة).
  useEffect(() => setNoteDraft(sale?.note ?? ''), [sale?.id, sale?.note]);
  const handleCreate = useCallback(async () => {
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
  }, [reload, source]);

  const { nextRev, bumpRev } = useSaleRev(sale);

  const handleAdd = useCallback(async () => {
    if (!saleId || !sale || !selected) return;
    const picked = qtyForAdd(mode, numpad.text, selected.unit as Unit, selected.price);
    if (!picked.ok) {
      setMessage(t(picked.error));
      return;
    }
    const qty = picked.qty;
    setBusy(true);
    setMessage(null);
    try {
      await source.addLine({
        saleId,
        productId: selected.id,
        name: selected.name,
        unit: selected.unit as Unit,
        qty,
        price: selected.price,
        originalPrice: selected.price,
        baseRev: nextRev(),
      });
      bumpRev();
      setNumpad(reset());
      await refreshLines(saleId);
    } catch (error) {
      setMessage(t(errorCodeKey(error)));
    } finally {
      setBusy(false);
    }
  }, [bumpRev, mode, nextRev, numpad.text, refreshLines, sale, saleId, selected, source]);

  const handleRemove = useCallback(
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
    [bumpRev, nextRev, refreshLines, sale, saleId, showUndo, source],
  );

  const handleUndo = useCallback(async () => {
    if (!saleId || !sale || !undo) return;
    clearUndo();
    try {
      await source.updateLine({ saleId, lineId: undo.lineId, baseRev: nextRev(), removed: false });
      bumpRev();
      await refreshLines(saleId);
    } catch (error) {
      setMessage(t(errorCodeKey(error)));
    }
  }, [bumpRev, clearUndo, nextRev, refreshLines, sale, saleId, source, undo]);

  const handleSaveNote = useCallback(async () => {
    if (!saleId || !sale) return;
    // مفيش تغيير؟ مفيش عملية: onBlur كان بيبعت set_sale_note كل مرة، فكل خروج
    // من الخانة بيزوّد rev ويتسابق مع «إتمام» (عالي-6).
    if ((noteDraft.trim() || null) === (sale.note ?? null)) return;
    try {
      await source.setNote({ saleId, baseRev: nextRev(), note: noteDraft.trim() || null });
      bumpRev();
      await refreshLines(saleId);
    } catch (error) {
      setMessage(t(errorCodeKey(error)));
    }
  }, [bumpRev, nextRev, noteDraft, refreshLines, sale, saleId, source]);

  const handleVoid = useCallback(async () => {
    if (!saleId || !sale) return;
    try {
      await source.voidSale({ saleId, baseRev: nextRev(), reason: 'mistake' });
      await reload(null);
    } catch (error) {
      setMessage(t(errorCodeKey(error)));
    }
  }, [nextRev, reload, sale, saleId, source]);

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
        <Button variant="secondary" onClick={() => void handleCreate()} loading={busy}>
          {t('saleNewSale')}
        </Button>
      </header>

      <SaleTabs
        sales={openSales}
        activeId={saleId}
        onPick={(id) => {
          setSaleId(id);
          void refreshLines(id);
        }}
      />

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
          />
          <SaleInvoiceColumn
            lines={liveLines}
            locked={locked}
            busy={busy}
            undo={undo}
            onRemove={(line) => void handleRemove(line)}
            onUndo={() => void handleUndo()}
            note={noteDraft}
            onNote={setNoteDraft}
            onSaveNote={() => void handleSaveNote()}
            total={total}
            onVoid={() => void handleVoid()}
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
        onSaveNote={() => void handleSaveNote()}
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
            setBusy(true);
            try {
              await source.finalize({
                saleId: sale.id,
                baseRev: nextRev(),
                paidCash: input.paidCash,
                customer: input.customer,
              });
              setPayOpen(false);
              setSheetOpen(false);
              onFinished?.(sale.id);
              await reload(null);
            } catch (error) {
              // الورقة بتتقفل الأول: الرسالة كانت بتختفي وراها (حرج-8).
              setPayOpen(false);
              setSheetOpen(false);
              setMessage(t(errorCodeKey(error)));
            } finally {
              setBusy(false);
            }
          }}
        />
      ) : null}
    </div>
  );
}
