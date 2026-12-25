/**
 * شاشة الجرد (المرحلة 6، بند 3) — للمالك بس.
 *
 * اختيار الشهر (افتراضي الشهر اللي فات في أول 5 أيام)، وقت عد صريح، سطر فراخ
 * حية، سطر لكل صنف مع «ما اتعدّش» كحالة افتراضية، إجمالي ثابت، تحذير قبل
 * الحفظ، وتاريخ جرد بالفرق. الجرد الناقص مسموح وموسوم — مش خطأ.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { EmptyState } from '../../ui/EmptyState';
import { ErrorState } from '../../ui/ErrorState';
import { Field } from '../../ui/Field';
import { Loading } from '../../ui/Loading';
import { MoneyText } from '../../ui/MoneyText';
import { showToast } from '../../ui/toast-store';
import { rejectionText } from '../../ui/rejection-text';
import { t } from '../../i18n/ar';
import { monthLabel } from '../../domain/report-copy';
import { monthEnd, pickCountForMonth, stockValue, type CountRow } from '../../domain/stock';
import type { ProductRow } from '../../data/repos/products';
import { currentMonthInCairo, todayInCairo, type ReportsSource } from './reports-source';

type Status = 'loading' | 'ready' | 'error';

interface DraftLine {
  qty: string;
  value: string;
  counted: boolean;
}

function daysBetween(left: string, right: string): number {
  const start = new Date(`${left}T00:00:00Z`).getTime();
  const end = new Date(`${right}T00:00:00Z`).getTime();
  return Math.round(Math.abs(start - end) / 86400000);
}

/** افتراضي الشهر: اللي فات لو إحنا في أول 5 أيام، وإلا الشهر الجاري. */
export function defaultCountMonth(today: string): string {
  const day = Number(today.slice(8, 10));
  if (day > 5) return today.slice(0, 7);
  const [year, month] = today.slice(0, 7).split('-').map(Number);
  if (!year || !month) return today.slice(0, 7);
  return month === 1
    ? `${String(year - 1).padStart(4, '0')}-12`
    : `${year}-${String(month - 1).padStart(2, '0')}`;
}

export function StockCountScreen({ source }: { source: ReportsSource }) {
  const today = todayInCairo();
  const [status, setStatus] = useState<Status>('loading');
  const [month, setMonth] = useState(defaultCountMonth(today));
  const [countedAt, setCountedAt] = useState(today);
  const [heads, setHeads] = useState('0');
  const [grams, setGrams] = useState('0');
  const [liveValue, setLiveValue] = useState('0');
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [draft, setDraft] = useState<Record<string, DraftLine>>({});
  const [counts, setCounts] = useState<CountRow[]>([]);
  const [pending, setPending] = useState<{ opId: string; targetMonth: string; total: number }[]>(
    [],
  );
  const [warning, setWarning] = useState<string[] | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, history, waiting] = await Promise.all([
        source.products(),
        source.counts(),
        source.pendingCounts(),
      ]);
      setProducts(list.filter((product) => product.active));
      setCounts(history);
      setPending(waiting);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, [source]);

  useEffect(() => {
    void load();
  }, [load]);

  const lines = useMemo(
    () =>
      products
        .filter((product) => draft[product.id]?.counted)
        .map((product) => ({
          productId: product.id,
          qty: Number(draft[product.id]?.qty ?? '0'),
          value: Number(draft[product.id]?.value ?? '0'),
        })),
    [products, draft],
  );

  const total = stockValue(Number(liveValue || '0'), lines);
  const accepted = pickCountForMonth(counts, month);

  function update(productId: string, patch: Partial<DraftLine>) {
    setDraft((current) => ({
      ...current,
      [productId]: { qty: '0', value: '0', counted: false, ...current[productId], ...patch },
    }));
  }

  function warningsFor(): string[] {
    const out: string[] = [];
    for (const line of lines) {
      if (line.value === 0 && line.qty > 0) out.push(t('countWarnZeroValue'));
    }
    if (daysBetween(countedAt, monthEnd(month)) > 3) out.push(t('countWarnFarDate'));
    return [...new Set(out)];
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await source.recordCount({
        targetMonth: month,
        countedAt: `${countedAt}T12:00:00.000Z`,
        liveHeads: Number(heads || '0'),
        liveGrams: Number(grams || '0'),
        liveValue: Number(liveValue || '0'),
        lines,
        supersedesId: accepted?.id ?? null,
      });
      showToast(t('countSaved'));
      setDraft({});
      setWarning(null);
      setConfirmReplace(false);
      await load();
    } catch (failure) {
      setError(rejectionText(failure instanceof Error ? failure.message : 'unknown'));
    } finally {
      setBusy(false);
    }
  }

  function requestSave() {
    const found = warningsFor();
    if (found.length > 0) {
      setWarning(found);
      return;
    }
    if (accepted) {
      setConfirmReplace(true);
      return;
    }
    void save();
  }

  if (status === 'loading') return <Loading rows={3} />;
  if (status === 'error')
    return <ErrorState title={t('reportsFailed')} onRetry={() => void load()} />;

  return (
    <section className="page">
      <div className="screen-head">
        <h1 className="screen-title">{t('countTitle')}</h1>
      </div>
      <div className="card">
        <Field label={t('reportsMonth')} type="month" value={month} onChange={setMonth} />
        <Field label={t('countDate')} type="date" value={countedAt} onChange={setCountedAt} />
        <p className="muted">{t('countMonthHint', { month: monthLabel(month) })}</p>
      </div>
      <div className="card">
        <h2 className="card__title">{t('countLive')}</h2>
        <div className="row">
          <Field label={t('countHeads')} numeric value={heads} onChange={setHeads} />
          <Field label={t('countGrams')} numeric value={grams} onChange={setGrams} />
          <Field label={t('countLiveValue')} numeric value={liveValue} onChange={setLiveValue} />
        </div>
      </div>
      <div className="card">
        <h2 className="card__title">{t('countProducts')}</h2>
        {products.length === 0 ? (
          <EmptyState title={t('countNoProducts')} />
        ) : (
          <div className="product-list">
            {products.map((product) => (
              <div className="product-row" key={product.id}>
                <span>{product.name}</span>
                <label className="row">
                  <input
                    type="checkbox"
                    checked={draft[product.id]?.counted ?? false}
                    onChange={(event) => update(product.id, { counted: event.target.checked })}
                    aria-label={t('countCounted', { name: product.name })}
                  />
                  <span className="muted">
                    {draft[product.id]?.counted ? t('countCountedYes') : t('countNotCounted')}
                  </span>
                </label>
                {draft[product.id]?.counted ? (
                  <span className="row">
                    <Field
                      label={t('countQty')}
                      numeric
                      value={draft[product.id]?.qty ?? '0'}
                      onChange={(value) => update(product.id, { qty: value })}
                    />
                    <Field
                      label={t('countLineValue')}
                      numeric
                      value={draft[product.id]?.value ?? '0'}
                      onChange={(value) => update(product.id, { value })}
                    />
                  </span>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="save-bar">
        <strong>{t('countTotal')}</strong>
        <MoneyText piastres={total} strong />
        <Button onClick={requestSave} loading={busy}>
          {t('countSave')}
        </Button>
      </div>
      {error ? (
        <p className="banner banner--danger" role="alert">
          {error}
        </p>
      ) : null}
      <div className="card">
        <h2 className="card__title">{t('countHistory')}</h2>
        {pending.length > 0 ? (
          <p className="muted">{t('countPending', { count: pending.length })}</p>
        ) : null}
        {counts.length === 0 ? (
          <EmptyState title={t('countNoHistory')} />
        ) : (
          <div className="product-list">
            {[...counts]
              .sort((left, right) => (left.countedAt < right.countedAt ? 1 : -1))
              .map((count) => (
                <div className="product-row" key={count.id}>
                  <span>{monthLabel(count.targetMonth)}</span>
                  <MoneyText piastres={count.totalValue} />
                  <span className="muted">
                    {count.partial ? t('countPartial') : t('countComplete')}
                  </span>
                </div>
              ))}
          </div>
        )}
      </div>
      <Dialog
        open={warning !== null}
        title={t('countWarnTitle')}
        onClose={() => setWarning(null)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setWarning(null)}>
              {t('countCancel')}
            </Button>
            <Button
              onClick={() => {
                setWarning(null);
                if (accepted) setConfirmReplace(true);
                else void save();
              }}
            >
              {t('countContinue')}
            </Button>
          </>
        }
      >
        <ul>
          {(warning ?? []).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </Dialog>
      <Dialog
        open={confirmReplace}
        title={t('countReplaceTitle')}
        onClose={() => setConfirmReplace(false)}
        actions={
          <>
            <Button variant="secondary" onClick={() => setConfirmReplace(false)}>
              {t('countCancel')}
            </Button>
            <Button onClick={() => void save()} loading={busy}>
              {t('countReplaceConfirm')}
            </Button>
          </>
        }
      >
        <p>{t('countReplaceBody', { month: monthLabel(month) })}</p>
      </Dialog>
    </section>
  );
}
