/**
 * شاشة البيع (المرحلة 3، بند 6).
 *
 * التكوين ملزم من الخطة: على 1280 عمود إدخال + عمود فاتورة، وعلى 390 شريط
 * أصناف + بطاقة إدخال + لوحة أرقام + شريط ملخص ثابت تحت بيفتح ورقة الفاتورة.
 *
 * الحساب كله في `domain/sale.ts` (السطر والإجمالي والتحويل)، والكتابة من
 * `sale-source` (بوابة الكتابة). الشاشة بتنظّم الحالة والتفاعل بس.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { ErrorState } from '../../ui/ErrorState';
import { Loading } from '../../ui/Loading';
import { MoneyText } from '../../ui/MoneyText';
import { Numpad } from '../../ui/Numpad';
import { Sheet } from '../../ui/Sheet';
import { SyncPill } from '../../ui/SyncPill';
import { EMPTY_NUMPAD, press, reset, type NumpadState } from '../../ui/numpad-state';
import { t } from '../../i18n/ar';
import { formatMoney } from '../../domain/money';
import { parseMoneyInput } from '../../domain/amount-input';
import {
  formatQty,
  gramsForAmount,
  lineTotal,
  parseQtyInput,
  saleTotals,
  type Unit,
} from '../../domain/sale';
import type { CustomerRow } from '../../domain/customers';
import { PaymentSheet } from './PaymentSheet';
import type { SaleSource } from './sale-source';
import type { SaleLineRow, SaleRow } from '../../data/repos/sales';
import type { ProductRow } from '../../data/repos/products';

type Mode = 'weight' | 'amount';
type Status = 'loading' | 'ready' | 'error';

const UNDO_MS = 5000;

export interface SaleScreenProps {
  source: SaleSource;
  /** يُمرَّر في المعرض ببيانات ثابتة. */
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
  const [mode, setMode] = useState<Mode>('weight');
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
  const headProducts = products.filter((product) => product.unit === 'head');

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

  const entryLabel =
    mode === 'weight'
      ? `${t('saleEntryLabel')} (${selected?.unit === 'kg' ? 'كجم' : 'عدد'})`
      : t('saleAmountLabel');

  return (
    <div className="sale">
      <header className="sale__top">
        <h1 className="sale__title">{t('saleTitle')}</h1>
        <SyncPill />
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
          <section className="sale__entry">
            <div className="sale__strip" aria-label={t('saleProductStrip')}>
              {products.length === 0 ? (
                <span className="sale__strip-empty">{t('saleNoProducts')}</span>
              ) : (
                products
                  .filter((product) => product.unit !== 'head')
                  .map((product) => (
                    <button
                      key={product.id}
                      type="button"
                      className={`sale__chip ${selected?.id === product.id ? 'sale__chip--active' : ''}`.trim()}
                      onClick={() => setSelected(product)}
                    >
                      {product.name}
                    </button>
                  ))
              )}
              {headProducts.length > 0 ? (
                <button
                  type="button"
                  className="sale__chip sale__chip--head"
                  onClick={() => setSelected(headProducts[0] ?? null)}
                >
                  {t('saleAddHead')}
                </button>
              ) : null}
            </div>

            <div className="sale__mode" role="group">
              <button
                type="button"
                className={mode === 'weight' ? 'is-active' : ''}
                onClick={() => setMode('weight')}
              >
                {t('saleByWeight')}
              </button>
              <button
                type="button"
                className={mode === 'amount' ? 'is-active' : ''}
                onClick={() => setMode('amount')}
              >
                {t('saleByAmount')}
              </button>
            </div>

            <div className="sale__entry-card">
              <span className="sale__entry-name">{selected?.name ?? '—'}</span>
              <span className="sale__entry-price">
                <MoneyText piastres={selected?.price ?? 0} suffix="/ كجم" />
              </span>
              <span className="sale__entry-label">{entryLabel}</span>
              <output className="sale__entry-value">
                <bdi dir="ltr">{numpad.text || '0'}</bdi>
              </output>
            </div>

            <Numpad
              state={numpad}
              onPress={(key) => setNumpad((state) => press(state, key))}
              onEnter={() => void handleAdd()}
              enterLabel={t('saleAddLine')}
              disabled={busy || locked || !selected}
            />
          </section>

          <section className="sale__invoice" aria-label={t('saleLines')}>
            {locked ? <p className="sale__locked">{t('saleLockedHint')}</p> : null}
            {liveLines.length === 0 ? (
              <p className="sale__lines-empty">{t('saleLinesEmpty')}</p>
            ) : (
              <ul className="sale__lines">
                {liveLines.map((line) => (
                  <li key={line.id} className="sale__line">
                    <span className="sale__line-name">{line.name_snapshot}</span>
                    <span className="sale__line-qty">
                      <bdi dir="ltr">
                        {formatQty(line.unit, line.qty)} × {formatMoney(line.price_snapshot)}
                      </bdi>
                    </span>
                    <MoneyText piastres={line.line_total} />
                    <button
                      type="button"
                      className="sale__line-remove"
                      onClick={() => void handleRemove(line)}
                      disabled={busy || locked}
                      aria-label={`${t('saleRemove')} ${line.name_snapshot}`}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {undo ? (
              <div className="sale__undo" role="status">
                <span>{undo.name}</span>
                <Button variant="ghost" onClick={() => void handleUndo()}>
                  {t('saleUndo')}
                </Button>
              </div>
            ) : null}

            <label className="sale__note">
              <span>{t('saleNote')}</span>
              <textarea
                value={noteDraft}
                maxLength={500}
                placeholder={t('saleNotePlaceholder')}
                onChange={(event) => setNoteDraft(event.target.value)}
                onBlur={() => void handleSaveNote()}
                disabled={locked}
              />
            </label>

            <div className="sale__total">
              <span>{t('saleTotal')}</span>
              <MoneyText piastres={total} strong />
            </div>

            <div className="sale__actions">
              <Button variant="ghost" onClick={() => void handleVoid()} disabled={busy || locked}>
                {t('saleVoid')}
              </Button>
              <Button
                size="lg"
                onClick={() => setPayOpen(true)}
                disabled={busy || locked || liveLines.length === 0}
              >
                {t('saleFinish')}
              </Button>
            </div>
          </section>
        </div>
      )}

      <div className="sale__bar">
        <button type="button" className="sale__bar-button" onClick={() => setSheetOpen(true)}>
          <span>
            {t('saleSummaryBar', { count: liveLines.length, total: formatMoney(total) })}
          </span>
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

/** كود الخطأ ← مفتاح نص: أي كود مش معروف بيرجع رسالة عامة. */
function errorCodeKey(error: unknown): Parameters<typeof t>[0] {
  const code = (error as { code?: string; message?: string })?.code ?? '';
  const table: Record<string, Parameters<typeof t>[0]> = {
    'device_not_sale': 'saleErrDevice',
    'sale_not_found': 'saleErrNotFound',
    'sale_not_open': 'saleErrNotOpen',
    'not_sale_owner': 'saleErrNotOwner',
    'payment_exceeds_total': 'saleErrPayment',
    'credit_without_customer': 'saleErrCreditCustomer',
    'lines_empty': 'saleErrEmpty',
    'too_many_lines': 'saleErrTooMany',
    'line_qty_out_of_range': 'saleErrQty',
    'line_price_out_of_range': 'saleErrPrice',
    'unit_mismatch': 'saleErrUnit',
    'duplicate_line': 'saleErrDuplicate',
    'receipt_conflict': 'saleErrReceipt',
    'day_seq_conflict': 'saleErrDaySeq',
    'sale_rev_conflict': 'saleErrRevConflict',
    'owner_changed': 'saleErrOwnerChanged',
    'lines_diverged': 'saleErrLinesDiverged',
    'total_mismatch': 'saleErrTotal',
    'rows_mismatch': 'saleErrRows',
    'permission_denied': 'saleErrPermission',
    'permission_pending': 'saleErrPending',
    'no_session': 'saleErrPermission',
  };
  return table[code] ?? 'saleErrPermission';
}

export { lineTotal };
