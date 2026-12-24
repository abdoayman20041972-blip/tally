/**
 * شاشة أسعار اليوم (المرحلة 2، بند 7) — حسب صلاحية `daily_prices`.
 *
 * خانة سعر واحدة كبيرة لكل صنف، والسعر القديم جنبها، وزرار «حفظ الكل» واحد
 * بيبعت **دفعة واحدة** (`set_prices`): يا كلها تنجح يا كلها ترجع. التحويل للقروش
 * وتطبيع الأرقام العربية في `domain/prices.ts`، والكتابة من البوابة.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { ErrorState } from '../../ui/ErrorState';
import { Loading } from '../../ui/Loading';
import { showToast } from '../../ui/toast-store';
import { rejectionText } from '../../ui/rejection-text';
import { t } from '../../i18n/ar';
import { parsePrice, priceBatch, priceInputValue, type PriceError } from '../../domain/prices';
import type { ProductRow } from '../../data/repos/products';
import { PriceRow } from './PriceRow';
import type { PricesSource } from './prices-source';

type Status = 'loading' | 'ready' | 'error';

function priceErrorText(error: PriceError): string {
  if (error === 'empty') return t('pricesErrorEmpty');
  if (error === 'ambiguous') return t('pricesErrorAmbiguous');
  if (error === 'shape') return t('pricesErrorShape');
  if (error === 'min') return t('pricesErrorMin');
  return t('pricesErrorMax');
}

/** حالة النت للعرض بس: الحفظ نفسه بيشتغل أوفلاين ويتسجل في الطابور. */
function useOnline(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return online;
}

export function PricesScreen({ source }: { source: PricesSource }) {
  const [status, setStatus] = useState<Status>('loading');
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [locked, setLocked] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, PriceError>>({});
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const online = useOnline();

  const load = useCallback(async () => {
    try {
      const [rows, reviews] = await Promise.all([source.list(), source.lockedIds()]);
      setProducts(rows);
      setLocked(reviews);
      setDrafts(Object.fromEntries(rows.map((row) => [row.id, priceInputValue(row.price)])));
      setErrors({});
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, [source]);

  useEffect(() => {
    void load();
  }, [load]);

  const draftList = useMemo(
    () =>
      products.map((product) => ({
        productId: product.id,
        raw: drafts[product.id] ?? priceInputValue(product.price),
        base: product.price,
      })),
    [products, drafts],
  );

  const changed = draftList.filter((draft) => {
    const parsed = parsePrice(draft.raw);
    return parsed.ok && parsed.piastres !== draft.base;
  }).length;

  async function save() {
    const batch = priceBatch(draftList);
    setErrors(batch.errors);
    if (Object.keys(batch.errors).length > 0) return;
    if (batch.items.length === 0) {
      showToast(t('pricesNothingChanged'));
      return;
    }
    setSaving(true);
    setFailure(null);
    try {
      await source.save(batch.items);
      showToast(t('pricesSaved'), { tone: 'success' });
      await load();
    } catch (error) {
      // الدفعة كلها بترجع: مفيش سعر كاذب بيفضل على الشاشة.
      setFailure(rejectionText((error as Error).message));
      // بنعيد قراءة القيم من القاعدة: الدفعة كلها بترجع، فمفيش سعر كاذب بيفضل.
      await load();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page">
      <div className="screen-head">
        <div>
          <h1 className="screen-title">{t('pricesTitle')}</h1>
          <p className="muted">{t('pricesIntro')}</p>
        </div>
      </div>

      {failure ? (
        <Banner
          tone="danger"
          title={t('pricesBatchFailed')}
          actionLabel={t('errorRetry')}
          onAction={() => void save()}
        >
          {failure} — {t('pricesBatchFailedHint')}
        </Banner>
      ) : null}

      {status === 'loading' ? <Loading rows={5} /> : null}
      {status === 'error' ? (
        <ErrorState
          title={t('pricesLoadError')}
          hint={t('pricesLoadErrorHint')}
          onRetry={() => void load()}
        />
      ) : null}

      {status === 'ready' && products.length === 0 ? (
        <section className="card">
          <EmptyState title={t('pricesEmptyTitle')} hint={t('pricesEmptyHint')} />
        </section>
      ) : null}

      {status === 'ready' && products.length > 0 ? (
        <ul className="price-list">
          {products.map((product) => (
            <PriceRow
              key={product.id}
              product={product}
              value={drafts[product.id] ?? ''}
              error={errors[product.id] ? priceErrorText(errors[product.id] as PriceError) : null}
              locked={locked.includes(product.id)}
              disabled={saving}
              onChange={(value) => {
                setDrafts((current) => ({ ...current, [product.id]: value }));
                setErrors((current) => {
                  if (!current[product.id]) return current;
                  const next = { ...current };
                  delete next[product.id];
                  return next;
                });
              }}
            />
          ))}
        </ul>
      ) : null}

      {status === 'ready' && products.length > 0 ? (
        <div className="save-bar">
          <span className="save-bar__count">
            {changed > 0 ? t('pricesDirtyCount', { count: changed }) : t('pricesNothingChanged')}
          </span>
          {online ? null : <span className="save-bar__note">{t('pricesOfflineNote')}</span>}
          <Button size="lg" loading={saving} disabled={changed === 0} onClick={() => void save()}>
            {t('pricesSaveAll')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
