/**
 * شاشة البيع (المرحلة 3، بند 6): الحالة والكتابة، والتكوين من الخطة.
 *
 * على 1280: عمود إدخال + عمود فاتورة. على 390: نفس العمودين متراكمين، وشريط
 * ملخص ثابت تحت بيفتح ورقة فيها الأسطر والملاحظة والدفع.
 *
 * الحساب في `domain/sale.ts`، والكتابة من `sale-source` (بوابة الكتابة)،
 * والعرض في `SaleEntryColumn` و`SaleInvoiceColumn`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { ErrorState } from '../../ui/ErrorState';
import { Loading } from '../../ui/Loading';
import { MoneyText } from '../../ui/MoneyText';
import { Sheet } from '../../ui/Sheet';
import { EMPTY_NUMPAD, press, reset, type NumpadKey, type NumpadState } from '../../ui/numpad-state';
import { t } from '../../i18n/ar';
import { formatMoney } from '../../domain/money';
import { parseMoneyInput } from '../../domain/amount-input';
import { gramsForAmount, parseQtyInput, saleTotals, type Unit } from '../../domain/sale';
import type { CustomerRow } from '../../domain/customers';
import { PaymentSheet } from './PaymentSheet';
import { SaleEntryColumn, type SaleMode } from './SaleEntryColumn';
import { SaleInvoiceColumn } from './SaleInvoiceColumn';
import type { SaleSource } from './sale-source';
import type { SaleLineRow, SaleRow } from '../../data/repos/sales';
import type { ProductRow } from '../../data/repos/products';
import { errorCodeKey } from './sale-errors';

type Status = 'loading' | 'ready' | 'error';
const UNDO_MS = 5000;

export interface SaleScreenProps {
  source: SaleSource;
  onFinished?: (saleId: string) => void;
}

export function SaleScreen({ source, onFinished }: SaleScreenProps) {
  const [status, setStatus] = useState<Status>('loading');
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [openSales, setOpenSales] = useState<SaleRow[]>([]);
  const [underReview, setUnderReview] = useState<string[]>([]);
  const [saleId, setSaleId] = useState<string | null>(null);
  const [sale, setSale] = useState<SaleRow | null>(null);
  const [lines, setLines] = useState<SaleLineRow[]>([]);
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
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
        setNoteDraft(row?.note ?? '');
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
      if (undoTimer.current) window.clearTimeout(undoTimer.current);
    };
  }, [reload]);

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
  const locked = saleId !== null && underReview.includes(saleId);
  const headProduct = products.find((product) => product.unit === 'head') ?? null;

  const refreshLines = useCallback(
    async (id: string) => {
      const [row, lineRows] = await Promise.all([source.get(id), source.lines(id)]);
      setSale(row);
      setLines(lineRows);
    },
    [source],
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

      <div className="sale__tabs" role="tablist" aria-label={t('saleTitle')}>
        {openSales.map((row) => (
          <button
            key={row.id}
            type="button"
            role="tab"
            aria-selected={row.id === saleId}
            className={`sale__tab ${row.id === saleId ? 'sale__tab--active' : ''}`.trim()}
            onClick={() => {
              setSaleId(row.id);
              void refreshLines(row.id);
            }}
          >
            <span className="sale__tab-seq">{row.receipt_no.split('-').slice(-1)[0]}</span>
            <span className="sale__tab-device">{row.owner_device_code}</span>
            <MoneyText piastres={row.total} />
          </button>
        ))}
      </div>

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

      <div className="sale__bar">
        <button type="button" className="sale__bar-button" onClick={() => setSheetOpen(true)}>
          <span>{t('saleSummaryBar', { count: liveLines.length, total: formatMoney(total) })}</span>
        </button>
      </div>

      <Sheet open={sheetOpen} title={t('saleLines')} onClose={() => setSheetOpen(false)}>
        <ul className="sale__lines">
          {liveLines.map((line) => (
            <li key={line.id} className="sale__line">
              <span className="sale__line-name">{line.name_snapshot}</span>
              <MoneyText piastres={line.line_total} />
            </li>
          ))}
        </ul>
        <label className="sale__note">
          <span>{t('saleNote')}</span>
          <textarea
            value={noteDraft}
            maxLength={500}
            onChange={(event) => setNoteDraft(event.target.value)}
            onBlur={() => void handleSaveNote()}
          />
        </label>
        <Button onClick={() => setPayOpen(true)} disabled={liveLines.length === 0}>
          {t('saleFinish')}
        </Button>
      </Sheet>

      {sale ? (
        <PaymentSheet
          open={payOpen}
          total={total}
          sale={sale}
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
