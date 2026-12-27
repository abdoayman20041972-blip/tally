/**
 * شاشة الجرد (المرحلة 6، بند 3) — للمالك بس: شهر ووقت عد صريح، سطر فراخ حية،
 * سطر لكل صنف («ما اتعدّش» افتراضي)، إجمالي ثابت، تحذير قبل الحفظ، وتاريخ جرد.
 *
 * التحذيرات قبل الحفظ (بند 3 وقرار 9): قيمة صفر مع كمية، أو قيمة أكبر من 3×
 * متوسط الشهر السابق، أو تاريخ عد بعيد عن آخر الشهر بأكتر من 3 أيام — في اتجاه
 * واحد بس، فعدّ الشهر اللي فات في أول الشهر الجديد ما بياخدش تحذير كاذب.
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
import {
  daysAfter,
  defaultCountMonth,
  monthEnd,
  pickCountForMonth,
  previousMonth,
  stockValue,
  type AckRow,
  type CountRow,
} from '../../domain/stock';
import type { ProductRow } from '../../data/repos/products';
import type { PendingStockCount } from '../../data/repos/stock-count';
import { todayInCairo, type ReportsSource } from './reports-source';
import { AckPanel } from './AckPanel';
import { CountHistory } from './CountHistory';

type Status = 'loading' | 'ready' | 'error';

interface DraftLine {
  qty: string;
  value: string;
  counted: boolean;
}

/** رقم صحيح من نص فارغ = 0؛ الكسور بتترفض قبل ما توصل للسيرفر. */
function wholeNumber(value: string): number {
  const parsed = Number(value.trim() === '' ? '0' : value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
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
  const [acks, setAcks] = useState<AckRow[]>([]);
  const [pending, setPending] = useState<PendingStockCount[]>([]);
  const [warning, setWarning] = useState<string[] | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, history, waiting, acksNow] = await Promise.all([
        source.products(),
        source.counts(),
        source.pendingCounts(),
        source.acks(),
      ]);
      setAcks(acksNow);
      // الأصناف غير النشطة بتتعدّ برضه: الجرد بيقيس الموجود فعلًا (بند 2).
      setProducts(list);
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
          qty: wholeNumber(draft[product.id]?.qty ?? '0'),
          value: wholeNumber(draft[product.id]?.value ?? '0'),
        })),
    [products, draft],
  );

  const total = stockValue(wholeNumber(liveValue), lines);
  const accepted = pickCountForMonth(counts, month);
  const previous = pickCountForMonth(counts, previousMonth(month));
  // متوسط قيمة سطر الشهر السابق: إجمالي جرده المعتمد على عدد سطوره.
  const previousAverage =
    previous && previous.linesCount > 0
      ? Math.round(previous.totalValue / previous.linesCount)
      : null;

  const update = (productId: string, patch: Partial<DraftLine>) =>
    setDraft((current) => ({
      ...current,
      [productId]: { qty: '0', value: '0', counted: false, ...current[productId], ...patch },
    }));

  function warningsFor(): string[] {
    const out: string[] = [];
    for (const line of lines) {
      if (line.value === 0 && line.qty > 0) out.push(t('countWarnZeroValue'));
      if (previousAverage !== null && line.value > previousAverage * 3) {
        out.push(t('countWarnAverage', { value: previousAverage }));
      }
    }
    // اتجاه واحد: التحذير لما العد يبقى بعد آخر الشهر بأكتر من 3 أيام، مش قبله.
    if (daysAfter(monthEnd(month), countedAt) > 3) out.push(t('countWarnFarDate'));
    return [...new Set(out)];
  }

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await source.recordCount({
        targetMonth: month,
        // لو العد النهاردة، بنبعت الوقت الحالي — وقت ثابت في النهار ممكن يبقى
        // في المستقبل بتوقيت القاهرة الصبح فيترفض.
        countedAt: countedAt === today ? new Date().toISOString() : `${countedAt}T12:00:00.000Z`,
        liveHeads: wholeNumber(heads),
        liveGrams: wholeNumber(grams),
        liveValue: wholeNumber(liveValue),
        lines,
        supersedesId: accepted?.id ?? null,
        note: note.trim() === '' ? null : note.trim(),
      });
      showToast(t('countSaved'));
      setDraft({});
      setWarning(null);
      setConfirmReplace(false);
      setNote('');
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
      <AckPanel
        source={source}
        month={month}
        counts={counts}
        acks={acks}
        today={today}
        onDone={() => void load()}
      />
      <CountHistory counts={counts} pending={pending} />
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
        <Field label={t('countReplaceNote')} value={note} onChange={setNote} />
        <p className="muted">{t('countReplaceNoteHint')}</p>
      </Dialog>
    </section>
  );
}
