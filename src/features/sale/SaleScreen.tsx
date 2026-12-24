/**
 * شاشة البيع (المرحلة 3، بند 6): الحالة والكتابة، والتكوين من الخطة.
 *
 * على 1280: عمود إدخال + عمود فاتورة. على 390: نفس العمودين متراكمين، وشريط
 * ملخص ثابت تحت بيفتح ورقة فيها الأسطر والملاحظة والدفع.
 *
 * الحساب في `domain/sale.ts`، والكتابة من `sale-source` (بوابة الكتابة)،
 * والعرض في `SaleEntryColumn` و`SaleInvoiceColumn`.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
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
import { parseMoneyInput } from '../../domain/amount-input';
import { gramsForAmount, parseQtyInput, saleTotals, type Unit } from '../../domain/sale';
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

const UNDO_MS = 5000;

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
    underReview,
    customers,
    saleId,
    sale,
    lines,
    setSaleId,
    setStatus,
    reload,
    refreshLines,
    liveLines,
    total,
    locked,
    headProduct,
  } = data;

  // حالة الشاشة المحلية: الوضع (وزن/مبلغ)، لوحة الأرقام، الصنف المختار،
  // رسالة الخطأ، أوراق الدفع/الملخص، مؤقت الـUndo.
  const [mode, setMode] = useState<SaleMode>('weight');
  const [numpad, setNumpad] = useState<NumpadState>(EMPTY_NUMPAD);
  const [selected, setSelected] = useState<ProductRow | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [undo, setUndo] = useState<{ lineId: string; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const undoTimer = useRef<number | null>(null);

  // الملاحظة بتتبع الفاتورة المعروضة (تبديل تبويب أو إعادة قراءة).
  useEffect(() => {
    setNoteDraft(sale?.note ?? '');
  }, [sale?.id, sale?.note]);

  useEffect(
    () => () => {
      if (undoTimer.current) window.clearTimeout(undoTimer.current);
    },
    [],
  );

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

  const handleAdd = useCallback(async () => {
    if (!saleId || !sale || !selected) return;
    const text = numpad.text;
    if (!text) {
      setMessage(t('saleErrQty'));
      return;
    }
    let qty: number | null = null;
    if (mode === 'weight') {
      const parsed = parseQtyInput(text, selected.unit as Unit);
      if (!parsed.ok) {
        setMessage(t('saleErrQty'));
        return;
      }
      qty = parsed.qty;
    } else {
      const amount = parseMoneyInput(text);
      if (!amount.ok) {
        setMessage(t('saleErrPrice'));
        return;
      }
      qty = gramsForAmount(amount.piastres, selected.price);
      if (qty === null || qty <= 0) {
        setMessage(t('saleErrQty'));
        return;
      }
    }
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
        baseRev: sale.rev,
      });
      setNumpad(reset());
      await refreshLines(saleId);
    } catch (error) {
      setMessage(t(errorCodeKey(error)));
    } finally {
      setBusy(false);
    }
  }, [mode, numpad.text, refreshLines, sale, saleId, selected, source]);

  const handleRemove = useCallback(
    async (line: SaleLineRow) => {
      if (!saleId || !sale) return;
      await source.updateLine({ saleId, lineId: line.id, baseRev: sale.rev, removed: true });
      await refreshLines(saleId);
      setUndo({ lineId: line.id, name: line.name_snapshot });
      if (undoTimer.current) window.clearTimeout(undoTimer.current);
      undoTimer.current = window.setTimeout(() => setUndo(null), UNDO_MS);
    },
    [refreshLines, sale, saleId, source],
  );

  const handleUndo = useCallback(async () => {
    if (!saleId || !sale || !undo) return;
    if (undoTimer.current) window.clearTimeout(undoTimer.current);
    await source.updateLine({ saleId, lineId: undo.lineId, baseRev: sale.rev, removed: false });
    setUndo(null);
    await refreshLines(saleId);
  }, [refreshLines, sale, saleId, source, undo]);

  const handleSaveNote = useCallback(async () => {
    if (!saleId || !sale) return;
    await source.setNote({ saleId, baseRev: sale.rev, note: noteDraft.trim() || null });
    await refreshLines(saleId);
  }, [noteDraft, refreshLines, sale, saleId, source]);

  const handleVoid = useCallback(async () => {
    if (!saleId || !sale) return;
    await source.voidSale({ saleId, baseRev: sale.rev, reason: 'mistake' });
    await reload(null);
  }, [reload, sale, saleId, source]);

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

      {message ? (
        <p className="sale__message" role="status">
          {message}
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
                baseRev: sale.rev,
                paidCash: input.paidCash,
                customer: input.customer,
              });
              setPayOpen(false);
              setSheetOpen(false);
              onFinished?.(sale.id);
              await reload(null);
            } catch (error) {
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
