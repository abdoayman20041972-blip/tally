/**
 * شاشة الأصناف (المرحلة 2، بند 6) — للمالك بس.
 *
 * إضافة وتعديل وإيقاف (مش حذف) وترتيب بأسهم فوق/تحت. الإنشاء مالوش صف محلي
 * (السيرفر بيولّد `id`)، فالصنف الجديد بيظهر ككارت «مستني الرفع» من `pending_ops`
 * لحد ما ينزل بالمزامنة — والرفع نفسه بيحصل فورًا بإشارة البوابة.
 */
import { useCallback, useEffect, useState } from 'react';
import { watchSyncChanges } from '../../data/repos/sync-watch';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { EmptyState } from '../../ui/EmptyState';
import { ErrorState } from '../../ui/ErrorState';
import { Loading } from '../../ui/Loading';
import { Sheet } from '../../ui/Sheet';
import { showToast } from '../../ui/toast-store';
import { rejectionText } from '../../ui/rejection-text';
import { t } from '../../i18n/ar';
import { PageHead } from '../../ui/PageHead';
import {
  moveItem,
  nextSort,
  orderChanged,
  orderProducts,
  sortItems,
  toUnit,
} from '../../domain/products';
import type { PendingProduct, ProductRow as ProductRowData } from '../../data/repos/products';
import { PriceEditSheet } from '../prices/PriceEditSheet';
import { ProductForm, type ProductFormValues } from './ProductForm';
import { ProductRow } from './ProductRow';
import type { ProductsSource } from './products-source';

type Status = 'loading' | 'ready' | 'error';

type SheetState = { mode: 'create' } | { mode: 'edit'; product: ProductRowData } | null;

export function ProductsScreen({ source }: { source: ProductsSource }) {
  const [status, setStatus] = useState<Status>('loading');
  const [rows, setRows] = useState<ProductRowData[]>([]);
  const [pending, setPending] = useState<PendingProduct[]>([]);
  const [locked, setLocked] = useState<string[]>([]);
  const [sheet, setSheet] = useState<SheetState>(null);
  const [stopping, setStopping] = useState<ProductRowData | null>(null);
  // ورقة السعر: صنف واحد في المرة، وبتتفتح من السعر نفسه في الصف.
  const [pricing, setPricing] = useState<ProductRowData | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, creates, reviews] = await Promise.all([
        source.list(),
        source.pendingCreates(),
        source.lockedIds(),
      ]);
      setRows(orderProducts(list));
      setPending(creates);
      setLocked(reviews);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, [source]);

  useEffect(() => {
    void load();
  }, [load]);

  // صف نزل بالمزامنة = القايمة تتحدّث وهي مفتوحة (بند 13/14).
  useEffect(() => {
    return watchSyncChanges(() => {
      void load();
    });
  }, [load]);

  async function submitCreate(values: ProductFormValues) {
    setBusy(true);
    setFormError(null);
    try {
      await source.create({
        name: values.name,
        unit: values.unit,
        sort: nextSort(rows),
        ...(values.price === null ? {} : { price: values.price }),
      });
      setSheet(null);
      showToast(t('productsCreated'), { tone: 'success' });
      await load();
    } catch (error) {
      setFormError(rejectionText((error as Error).message));
    } finally {
      setBusy(false);
    }
  }

  async function submitEdit(product: ProductRowData, values: ProductFormValues) {
    setBusy(true);
    setFormError(null);
    try {
      await source.update({ productId: product.id, name: values.name, unit: values.unit });
      setSheet(null);
      showToast(t('productsUpdated'), { tone: 'success' });
      await load();
    } catch (error) {
      setFormError(rejectionText((error as Error).message));
    } finally {
      setBusy(false);
    }
  }

  async function setActive(product: ProductRowData, active: boolean) {
    setBusy(true);
    setStopping(null);
    try {
      await source.setActive(product.id, active);
      showToast(active ? t('productsResumedToast') : t('productsStoppedToast'), {
        tone: 'success',
      });
      await load();
    } catch (error) {
      showToast(rejectionText((error as Error).message), { tone: 'danger' });
    } finally {
      setBusy(false);
    }
  }

  async function move(index: number, direction: 'up' | 'down') {
    const next = moveItem(rows, index, direction);
    const before = rows.map((row) => row.id);
    if (
      !orderChanged(
        before,
        next.map((row) => row.id),
      )
    )
      return;
    // الترتيب متفائل على الشاشة؛ السيرفر بيثبّته بالمزامنة.
    setRows(next);
    setBusy(true);
    try {
      await source.reorder(sortItems(next.map((row) => row.id)));
      showToast(t('productsReordered'), { tone: 'info' });
    } catch (error) {
      setRows(rows);
      showToast(rejectionText((error as Error).message), { tone: 'danger' });
    } finally {
      setBusy(false);
    }
  }

  const editing = sheet?.mode === 'edit' ? sheet.product : null;
  const isEmpty = status === 'ready' && rows.length === 0 && pending.length === 0;

  return (
    <div className="page">
      <PageHead title={t('productsTitle')}>
        <Button
          onClick={() => {
            setFormError(null);
            setSheet({ mode: 'create' });
          }}
          disabled={status !== 'ready'}
        >
          {t('productsAdd')}
        </Button>
      </PageHead>

      {status === 'loading' ? <Loading rows={4} /> : null}
      {status === 'error' ? (
        <ErrorState
          title={t('productsLoadError')}
          hint={t('productsLoadErrorHint')}
          onRetry={() => void load()}
        />
      ) : null}

      {isEmpty ? (
        <section className="card">
          <EmptyState
            title={t('productsEmptyTitle')}
            hint={t('productsEmptyHint')}
            action={
              <Button
                onClick={() => {
                  setFormError(null);
                  setSheet({ mode: 'create' });
                }}
              >
                {t('productsAdd')}
              </Button>
            }
          />
        </section>
      ) : null}

      {status === 'ready' && !isEmpty ? (
        <>
          <ul className="product-list">
            {rows.map((product, index) => (
              <ProductRow
                key={product.id}
                product={product}
                index={index}
                count={rows.length}
                locked={locked.includes(product.id)}
                busy={busy}
                onMove={(direction) => void move(index, direction)}
                onEdit={() => {
                  setFormError(null);
                  setSheet({ mode: 'edit', product });
                }}
                onEditPrice={() => setPricing(product)}
                onToggleActive={() => {
                  if (product.active) setStopping(product);
                  else void setActive(product, true);
                }}
              />
            ))}
          </ul>
        </>
      ) : null}

      {pending.length > 0 ? (
        <section className="card pending-card">
          <h2 className="card__title">{t('productsPendingTitle')}</h2>
          <ul className="list">
            {pending.map((item) => (
              <li className="list__row" key={item.opId}>
                <span className="list__member">{item.name}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <PriceEditSheet
        product={pricing}
        save={source.savePrice}
        onClose={() => setPricing(null)}
        onSaved={(productId, price) => {
          setRows((current) =>
            current.map((row) => (row.id === productId ? { ...row, price } : row)),
          );
          void load();
        }}
      />

      <Sheet
        open={sheet !== null}
        title={editing ? t('productsFormEdit') : t('productsFormNew')}
        onClose={() => setSheet(null)}
      >
        {sheet ? (
          <ProductForm
            key={editing?.id ?? 'new'}
            mode={editing ? 'edit' : 'create'}
            initial={{
              name: editing?.name ?? '',
              unit: toUnit(editing?.unit ?? 'kg'),
              price: editing?.price ?? 0,
            }}
            busy={busy}
            error={formError}
            onSubmit={(values) => {
              if (editing) void submitEdit(editing, values);
              else void submitCreate(values);
            }}
            onCancel={() => setSheet(null)}
          />
        ) : null}
      </Sheet>

      <Dialog
        open={stopping !== null}
        title={t('productsStopTitle')}
        onClose={() => setStopping(null)}
        actions={
          <>
            <Button
              variant="danger"
              loading={busy}
              onClick={() => stopping && void setActive(stopping, false)}
            >
              {t('productsStop')}
            </Button>
            <Button variant="ghost" onClick={() => setStopping(null)}>
              {t('productsCancel')}
            </Button>
          </>
        }
      >
        <p>{t('productsStopBody')}</p>
      </Dialog>
    </div>
  );
}
