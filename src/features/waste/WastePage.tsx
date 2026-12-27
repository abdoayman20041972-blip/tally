/**
 * شاشة الهالك (بند 7): تسجيل كمية + تصحيح بيشاور على الأصل.
 *
 * الهالك **مش أثر مالي** في المرحلة 5: مفيش مبلغ في الشاشة ولا في الجدول، والقيمة
 * الاسترشادية (سعر الصنف) للعرض بس لو احتاجها المالك — الصافي هو الرقم المعروض.
 */
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { ErrorState } from '../../ui/ErrorState';
import { Field } from '../../ui/Field';
import { Loading } from '../../ui/Loading';
import { Select } from '../../ui/Select';
import { Sheet } from '../../ui/Sheet';
import { WeightText } from '../../ui/WeightText';
import { rejectionText } from '../../ui/rejection-text';
import { t } from '../../i18n/ar';
import { watchSyncChanges } from '../../data/repos/sync-watch';
import { currentShopId } from '../../data/repos/op-log';
import { listProducts, type ProductRow } from '../../data/repos/products';
import {
  correctWaste,
  listPendingWaste,
  listWaste,
  netByOrigin,
  recordWaste,
  type WasteRow,
} from '../../data/repos/waste';
import { usePermissions } from '../permissions/usePermissions';
import { ScreenGate } from '../permissions/ScreenGate';

/** وحدة الصنف بالعربي — `piece`/`head` كانت بتطلع إنجليزي في الشاشة. */
function unitLabel(unit: string): string {
  if (unit === 'kg') return t('unitKgLabel');
  if (unit === 'head') return t('unitHeadLabel');
  return t('unitPieceLabel');
}

function WastePageInner() {
  const permissions = usePermissions();
  const canManage = permissions.can('manage_products');
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [rows, setRows] = useState<WasteRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [pending, setPending] = useState<{ opId: string }[]>([]);
  const [shopId, setShopId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [correcting, setCorrecting] = useState<WasteRow | null>(null);
  const [productId, setProductId] = useState('');
  const [qty, setQty] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const shop = await currentShopId();
      if (!shop) {
        setStatus('ready');
        return;
      }
      const [wasteRows, productRows, pendingRows] = await Promise.all([
        listWaste(shop),
        listProducts(shop),
        listPendingWaste(),
      ]);
      setShopId(shop);
      setRows(wasteRows);
      setProducts(productRows.filter((row) => row.active));
      setPending(pendingRows);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, attempt]);

  useEffect(() => watchSyncChanges(() => setAttempt((value) => value + 1)), []);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  const nets = netByOrigin(rows);
  const selected = products.find((row) => row.id === productId) ?? null;

  async function submit() {
    if (!shopId) return;
    const unit = correcting ? correcting.unit : (selected?.unit ?? 'kg');
    // أصناف الكيلو: المستخدم بيكتب كيلو، والتخزين بالجرام (3 كجم = 3000).
    // الشاشة كانت بتبعت الرقم زي ما هو فـ«3» بتتخزن 3 جرام (جولة الفحص
    // الخارجي، عالي-4).
    // في الكيلو الفاصلة العشرية هي «,» في الاستخدام المصري: «1,5» = كيلو ونص،
    // مش 15 كيلو (جولة موس). في القطعة/الراس الفاصلة ألفية وبتتشال.
    const typed = Number(unit === 'kg' ? qty.replace(/,/g, '.') : qty.replace(/,/g, ''));
    const quantity = unit === 'kg' ? Math.round(typed * 1000) : Math.round(typed);
    if (!productId) {
      setProblem(t('wasteProductRequired'));
      return;
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      setProblem(t('wasteQtyRequired'));
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      if (correcting) {
        await correctWaste({
          shopId,
          correctionOf: correcting.id,
          baseRev: correcting.rev,
          qty: quantity,
          unit: correcting.unit,
          note: note.trim() === '' ? null : note.trim(),
        });
      } else if (selected) {
        await recordWaste({
          shopId,
          productId,
          qty: quantity,
          unit: selected.unit,
          note: note.trim() === '' ? null : note.trim(),
        });
      }
      setFormOpen(false);
      setCorrecting(null);
      setQty('');
      setNote('');
      reload();
    } catch (error) {
      // رفض البوابة (`bad_qty`/`over_correction`/`product_inactive`) كان بيضيع
      // في صمت: الورقة بتقفل من غير ما تقول حاجة.
      setProblem(rejectionText(error instanceof Error ? error.message : String(error)));
    } finally {
      setBusy(false);
    }
  }

  function openCorrect(row: WasteRow) {
    setCorrecting(row);
    setProductId(row.productId ?? '');
    setQty('');
    setNote('');
    setProblem(null);
    setFormOpen(true);
  }

  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">{t('wasteTitle')}</h1>
        <p className="muted">{t('wasteIntro')}</p>
        {canManage ? (
          <div className="row">
            <Button
              onClick={() => {
                setCorrecting(null);
                setProductId('');
                setQty('');
                setNote('');
                setProblem(null);
                setFormOpen(true);
              }}
            >
              {t('wasteAdd')}
            </Button>
          </div>
        ) : null}
      </section>

      {status === 'loading' ? <Loading rows={3} /> : null}
      {status === 'error' ? <ErrorState title={t('wasteLoadFailed')} onRetry={reload} /> : null}

      {pending.length > 0 ? (
        <section className="card">
          <p className="muted">
            {pending.length} {t('wastePendingLabel')}
          </p>
        </section>
      ) : null}

      {status === 'ready' && rows.length === 0 && pending.length === 0 ? (
        <section className="card">
          <EmptyState title={t('wasteEmptyTitle')} hint={t('wasteEmptyHint')} />
        </section>
      ) : null}

      {rows.length > 0 ? (
        <section className="card">
          <ul className="list">
            {rows.map((row) => (
              <li className="list__row list__row--wrap" key={row.id}>
                <div className="list__body">
                  <span>{row.productName}</span>
                  <span className="muted">{row.businessDate}</span>
                  {row.kind === 'correction' ? (
                    <span className="chip">{t('wasteCorrect')}</span>
                  ) : null}
                  <span className="muted">
                    {t('wasteNet')}:{' '}
                    {row.unit === 'kg' ? (
                      <WeightText
                        grams={row.kind === 'waste' ? (nets.get(row.id) ?? row.qty) : row.qty}
                      />
                    ) : (
                      <>
                        {row.kind === 'waste' ? (nets.get(row.id) ?? row.qty) : row.qty}{' '}
                        {unitLabel(row.unit)}
                      </>
                    )}
                  </span>
                </div>
                {canManage && row.kind === 'waste' ? (
                  <Button variant="ghost" onClick={() => openCorrect(row)}>
                    {t('wasteCorrect')}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <Sheet
        open={formOpen}
        title={correcting ? t('wasteCorrectTitle') : t('wasteAdd')}
        onClose={() => setFormOpen(false)}
        footer={
          <div className="row">
            <Button loading={busy} onClick={() => void submit()}>
              {correcting ? t('wasteCorrectConfirm') : t('wasteSave')}
            </Button>
            <Button variant="ghost" onClick={() => setFormOpen(false)}>
              {t('suppliersCancel')}
            </Button>
          </div>
        }
      >
        {correcting ? (
          <p className="muted">{t('wasteCorrectBody')}</p>
        ) : (
          <Select
            label={t('wasteProduct')}
            value={productId}
            options={products.map((row) => ({ value: row.id, label: row.name }))}
            onChange={setProductId}
          />
        )}
        <Field
          label={`${t('wasteQty')} — ${unitLabel(correcting ? correcting.unit : (selected?.unit ?? 'kg'))}`}
          value={qty}
          onChange={setQty}
          decimal
        />
        {(correcting ? correcting.unit : selected?.unit) === 'kg' ? (
          <p className="muted">{t('wasteQtyKgHint')}</p>
        ) : null}
        <Field label={t('wasteNote')} value={note} onChange={setNote} maxLength={500} />
        {problem ? (
          <p className="tag tag--warning" role="alert">
            {problem}
          </p>
        ) : null}
      </Sheet>
    </div>
  );
}

/**
 * الشاشة محروسة بصلاحية `manage_products`: المفتاح بقى بيفتح الهالك للكاشير بس
 * (الأصناف نفسها مالك-بس في السيرفر)، والقفل هنا بيمنع فتح الرابط بالكتابة
 * من غير الصلاحية (جولة الفحص الخارجي، منخفض-7).
 */
export function WastePage() {
  return (
    <ScreenGate permission="manage_products">
      <WastePageInner />
    </ScreenGate>
  );
}
