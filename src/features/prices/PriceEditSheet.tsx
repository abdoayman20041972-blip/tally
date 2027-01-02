/**
 * ورقة تعديل سعر صنف واحد (طلب المستخدم، 2 يناير 2027).
 *
 * السعر بيتعدل من مكانين بس: صفحة الأصناف وشاشة البيع — مفيش تبويب «أسعار»
 * منفصل. الورقة دي هي المكان الوحيد اللي بيكتب، فالشاشتين بيتشاركوا نفس
 * التحويل ونفس التحقق ونفس العملية.
 *
 * الكتابة عملية `set_prices` واحدة من البوابة (`base_price` = السعر اللي
 * الجهاز شافه)، يعني نفس العقد اللي على السيرفر في 0031: سعر خارج النطاق
 * بيترفض قبل أي كتابة، وسعر اتغيّر على جهاز تاني بيرجع للمراجعة بدل ما يدوس
 * عليه. والحفظ محكوم بصلاحية `daily_prices` زي شاشة الأسعار القديمة.
 */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { MoneyText } from '../../ui/MoneyText';
import { Sheet } from '../../ui/Sheet';
import { showToast } from '../../ui/toast-store';
import { rejectionText } from '../../ui/rejection-text';
import { t } from '../../i18n/ar';
import { priceEdit, priceFieldValue } from '../../domain/prices';
import type { ProductRow } from '../../data/repos/products';
import { unitLabel } from '../sale/unit-label';
import { priceErrorText } from './price-error-text';

export interface PriceEditSheetProps {
  /** الصنف المفتوح في الورقة، أو null = الورقة مقفولة. */
  product: ProductRow | null;
  /** الكتابة (set_prices) — بتيجي من مصدر الشاشة عشان تتختبر وتتعرض في المعرض. */
  save: (items: { product_id: string; price: number; base_price: number }[]) => Promise<void>;
  onClose: () => void;
  /** بعد الحفظ: الشاشة بتحدّث الصنف بسعره الجديد من غير ما تقرأ من جديد. */
  onSaved: (productId: string, price: number) => void;
}

export function PriceEditSheet({ product, save, onClose, onSaved }: PriceEditSheetProps) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // كل فتح = خانة جديدة من سعر الصنف الحالي (ونفس الحالة لو السعر اتغيّر
  // بالمزامنة والورقة مفتوحة).
  const productId = product?.id ?? null;
  const productPrice = product?.price ?? null;
  useEffect(() => {
    setValue(productPrice === null ? '' : priceFieldValue(productPrice));
    setError(null);
    setSaving(false);
  }, [productId, productPrice]);

  if (!product) return null;

  async function submit() {
    if (!product) return;
    const edit = priceEdit(product.id, product.price, value);
    if (edit.kind === 'error') {
      setError(priceErrorText(edit.error));
      return;
    }
    if (edit.kind === 'noop') {
      onClose();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await save([edit.item]);
      showToast(t('priceEditSaved'), { tone: 'success' });
      onSaved(product.id, edit.item.price);
      onClose();
    } catch (failure) {
      // الرفض بيقول سببه (سعر مش مقبول، صلاحية، تعارض) — مش رسالة عامة.
      setError(rejectionText((failure as Error).message));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={product !== null} title={t('priceEditTitle')} onClose={onClose}>
      <form
        className="form price-edit"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <p className="price-edit__product">{product.name}</p>
        <p className="price-edit__current">
          <span className="muted">{t('pricesOld')}</span>{' '}
          {product.price > 0 ? (
            <>
              <MoneyText piastres={product.price} />
              <span className="price-edit__unit">/ {unitLabel(product.unit)}</span>
            </>
          ) : (
            <span className="muted">{t('pricesNoOld')}</span>
          )}
        </p>
        <Field
          label={t('priceEditField', { unit: unitLabel(product.unit) })}
          value={value}
          numeric
          decimal
          autoComplete="off"
          autoFocus
          onChange={(next) => {
            setValue(next);
            setError(null);
          }}
          {...(error ? { error } : {})}
        />
        <div className="row">
          <Button type="submit" loading={saving}>
            {t('priceEditSave')}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {t('productsCancel')}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
