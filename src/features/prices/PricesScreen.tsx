/**
 * شاشة أسعار اليوم (المرحلة 2، بند 7) — حسب صلاحية `daily_prices`.
 *
 * خانة سعر واحدة كبيرة لكل صنف، والسعر القديم جنبها، وزرار «حفظ الكل» واحد
 * بيبعت **دفعة واحدة** (`set_prices`): يا كلها تنجح يا كلها ترجع. التحويل للقروش
 * وتطبيع الأرقام العربية في `domain/prices.ts`، والكتابة من البوابة.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Banner } from '../../ui/Banner';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { ErrorState } from '../../ui/ErrorState';
import { Loading } from '../../ui/Loading';
import { showToast } from '../../ui/toast-store';
import { rejectionText } from '../../ui/rejection-text';
import { t } from '../../i18n/ar';
import { parsePrice, priceBatch, priceFieldValue, type PriceError } from '../../domain/prices';
import type { ProductRow } from '../../data/repos/products';
import { watchSyncChanges } from '../../data/repos/sync-watch';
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

export interface PricesScreenProps {
  source: PricesSource;
  /** صنف جاي من سجل العمليات: بيتعلّم ويتظبط عليه بدل ما المستخدم يدوّر. */
  highlightId?: string | null;
}

export function PricesScreen({ source, highlightId = null }: PricesScreenProps) {
  const [status, setStatus] = useState<Status>('loading');
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [locked, setLocked] = useState<string[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, PriceError>>({});
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  // الخانات اللي المستخدم عدّلها بنفسه. مقارنة النص بالقيمة الجديدة مش كفاية:
  // خانة نظيفة قيمتها القديمة بتفضل «مختلفة» بعد ما السيرفر يغيّر السعر، فكانت
  // هتتحسب تعديل وتترجع للسيرفر كتعارض وهمي (مراجعة ميوز، عالي-1).
  const touchedIds = useRef<Set<string>>(new Set());
  const online = useOnline();

  /**
   * `keepDrafts` = تحديث من المزامنة مش من المستخدم: الخانات اللي المستخدم
   * عدّلها بتفضل زي ما هي، والنظيفة بتاخد القيمة الجديدة (مراجعة جيمناي هليوم،
   * عالي-5). من غير كده أي صف ينزل من السيرفر بيمسح شغل نص مكتوب.
   */
  const load = useCallback(
    async (keepDrafts = false) => {
      try {
        const [rows, reviews] = await Promise.all([source.list(), source.lockedIds()]);
        setProducts(rows);
        setLocked(reviews);
        setDrafts((current) => {
          const next: Record<string, string> = {};
          for (const row of rows) {
            const fresh = priceFieldValue(row.price);
            const keep = keepDrafts && touchedIds.current.has(row.id);
            const existing = current[row.id];
            next[row.id] = keep && existing !== undefined ? existing : fresh;
          }
          return next;
        });
        setErrors({});
        setStatus('ready');
      } catch {
        setStatus('error');
      }
    },
    [source],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // صف سعر نزل بالمزامنة، أو عملية دخلت/خرجت من المراجعة: الشاشة تتحدّث.
  useEffect(() => watchSyncChanges(() => void load(true)), [load]);

  const draftList = useMemo(
    () =>
      products.map((product) => ({
        productId: product.id,
        raw: drafts[product.id] ?? priceFieldValue(product.price),
        base: product.price,
      })),
    [products, drafts],
  );

  const changed = draftList.filter((draft) => {
    const parsed = parsePrice(draft.raw);
    return parsed.ok && parsed.piastres !== draft.base;
  }).length;

  // «متغيّر» للنص بس، و«متلمّس» اللي بيفتح زرار الحفظ: الخانة اللي فيها خطأ إدخال
  // لازم تفتح الحفظ عشان الخطأ يظهر تحتها، وإلا الزرار بيفضل مقفول ومفيش رسالة
  // (مراجعة جيمناي هليوم، حرج-4).
  const touched = draftList.filter((draft) => draft.raw !== priceFieldValue(draft.base)).length;

  // الصنف اللي جاي من السجل: بينزل عليه الشاشة مرة واحدة بعد ما الصفوف تترسم.
  useEffect(() => {
    if (!highlightId) return;
    const field = document.getElementById(`price-${highlightId}`);
    field?.scrollIntoView({ block: 'center' });
  }, [highlightId, products]);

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
      touchedIds.current.clear();
      await load();
    } catch (error) {
      // الدفعة كلها بترجع: مفيش سعر كاذب بيفضل على الشاشة.
      setFailure(rejectionText((error as Error).message));
      // بنعيد قراءة القيم من القاعدة: الدفعة كلها بترجع، فمفيش سعر كاذب بيفضل.
      touchedIds.current.clear();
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
              highlighted={product.id === highlightId}
              disabled={saving}
              onChange={(value) => {
                // رجوع الخانة لقيمتها الأصلية = مش متلمّسة: من غير كده بتفضل
                // محفوظة كمسودة وترجّع سعر السيرفر الجديد لورا (ميوز جولة 2).
                if (value === priceFieldValue(product.price)) touchedIds.current.delete(product.id);
                else touchedIds.current.add(product.id);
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
          <Button size="lg" loading={saving} disabled={touched === 0} onClick={() => void save()}>
            {t('pricesSaveAll')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
