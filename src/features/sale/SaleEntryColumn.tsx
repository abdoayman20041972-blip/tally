/**
 * عمود الإدخال في شاشة البيع — الاتجاه 1 (1 يناير 2027): سطر واحد.
 *
 * حقل الصنف بقايمة منسدلة، والكمية بـ−/+ بأرقام كبيرة، والسعر في خانة والوحدة
 * كلمة صغيرة جوّاها، وزر «إضافة للفاتورة» جوه نفس الكارت. لوحة الأرقام وشريط
 * الشرائح اتشالوا من الشاشة (الكتابة من كيبورد الجهاز)، والعمليات نفسها ما
 * اتغيرتش: نفس `qtyForAdd` ونفس `addLine`.
 *
 * عرض بس — الحالة والكتابة في `SaleScreen`.
 */
import { useId } from 'react';
import { Button } from '../../ui/Button';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import type { ProductRow } from '../../data/repos/products';
import { ProductPicker } from './ProductPicker';
import { unitLabel } from './unit-label';

export type SaleMode = 'weight' | 'amount';

export interface SaleEntryColumnProps {
  products: ProductRow[];
  selected: ProductRow | null;
  onSelect: (product: ProductRow) => void;
  mode: SaleMode;
  onMode: (mode: SaleMode) => void;
  qtyText: string;
  onQtyText: (text: string) => void;
  onStep: (delta: number) => void;
  onAdd: () => void;
  /** +1 ذبح: بيضيف سطر بكمية 1 للصنف الجاهز بدل ما يختاره بس. */
  onAddHead: () => void;
  /** «صنف حرّ» (0094): بيفتح ورقة الاسم والوحدة والسعر — مش بيغيّر الشاشة. */
  onOpenFree: () => void;
  busy: boolean;
  locked: boolean;
  headProduct: ProductRow | null;
  /** الفاتورة المعروضة دلوقتي: تسلسلها ورقمها الكامل (مؤشر جنب الكمية). */
  currentInvoice: { no: string; full: string } | null;
  /** تعديل السعر متاح؟ (`daily_prices`) — من غيره الخانة للعرض بس. */
  canEditPrice: boolean;
  /** سعر الصنف المختار كنص في الخانة، وزر «إضافة السعر» بيظهر لما يتغيّر. */
  priceText: string;
  onPriceText: (text: string) => void;
  priceDirty: boolean;
  onSavePrice: () => void;
}

export function SaleEntryColumn({
  products,
  selected,
  onSelect,
  mode,
  onMode,
  qtyText,
  onQtyText,
  onStep,
  onAdd,
  onAddHead,
  onOpenFree,
  busy,
  locked,
  headProduct,
  currentInvoice,
  canEditPrice,
  priceText,
  onPriceText,
  priceDirty,
  onSavePrice,
}: SaleEntryColumnProps) {
  const disabled = busy || locked;
  const labelId = useId();
  const qtyLabelId = useId();
  const saleProducts = products.filter((product) => product.unit !== 'head');
  const qtyLabel = mode === 'weight' ? t('saleLineQty') : t('saleAmountLabel');

  return (
    <section className="sale__entry" aria-label={t('saleProduct')}>
      <div className="sale__mode" role="group" aria-label={t('saleEntryMode')}>
        <button
          type="button"
          className={mode === 'weight' ? 'is-active' : ''}
          aria-pressed={mode === 'weight'}
          onClick={() => onMode('weight')}
        >
          {t('saleByWeight')}
        </button>
        <button
          type="button"
          className={mode === 'amount' ? 'is-active' : ''}
          aria-pressed={mode === 'amount'}
          onClick={() => onMode('amount')}
        >
          {t('saleByAmount')}
        </button>
      </div>

      <div className="sale__field">
        <span className="sale__label" id={labelId}>
          {t('saleProduct')}
        </span>
        <div className="sale__product-row">
          {saleProducts.length === 0 ? (
            <p className="sale__strip-empty">{t('saleNoProducts')}</p>
          ) : (
            <ProductPicker
              products={saleProducts}
              selected={selected}
              onSelect={onSelect}
              labelId={labelId}
              disabled={disabled}
            />
          )}
          {/* مكان زر «صنف حرّ» (شغل تاني على نفس الشاشة): بيضاف هنا جانب الحقل. */}
          <div className="sale__product-actions">
            {headProduct ? (
              <button
                type="button"
                className="sale__head"
                onClick={onAddHead}
                disabled={disabled}
                title={t('saleAddHead')}
              >
                {t('saleAddHead')}
              </button>
            ) : null}
            <button type="button" className="sale__free" onClick={onOpenFree} disabled={disabled}>
              {t('saleFreeItem')}
            </button>
          </div>
        </div>
      </div>

      <div className="sale__fields">
        <div className="sale__field">
          <div className="sale__label-row">
            <span className="sale__label" id={qtyLabelId}>
              {qtyLabel}
            </span>
            {currentInvoice ? (
              <span className="sale__current" title={currentInvoice.full}>
                {t('saleCurrentInvoice')}
                <span className="sale__current-no" dir="ltr">
                  {currentInvoice.no}
                </span>
              </span>
            ) : null}
          </div>
          <div className="sale__stepper">
            <button
              type="button"
              className="sale__step"
              onClick={() => onStep(-1)}
              disabled={disabled}
              aria-label={t('saleQtyLess')}
            >
              −
            </button>
            <input
              className="sale__qty"
              value={qtyText}
              onChange={(event) => onQtyText(event.target.value)}
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              aria-labelledby={qtyLabelId}
              disabled={disabled}
            />
            <button
              type="button"
              className="sale__step"
              onClick={() => onStep(1)}
              disabled={disabled}
              aria-label={t('saleQtyMore')}
            >
              +
            </button>
          </div>
        </div>

        <div className="sale__field">
          <span className="sale__label">{t('saleLinePrice')}</span>
          <div className="sale__price">
            {canEditPrice ? (
              <input
                className="sale__price-input"
                value={priceText}
                onChange={(event) => onPriceText(event.target.value)}
                inputMode="decimal"
                autoComplete="off"
                placeholder="0"
                aria-label={t('saleLinePrice')}
                disabled={disabled || !selected}
              />
            ) : (
              <MoneyText piastres={selected?.price ?? 0} />
            )}
            <span className="sale__unit">{selected ? unitLabel(selected.unit) : ''}</span>
          </div>
        </div>
      </div>

      <div className="sale__add-row">
        {canEditPrice && priceDirty ? (
          <Button variant="secondary" onClick={onSavePrice} disabled={disabled}>
            {t('saleAddPrice')}
          </Button>
        ) : null}
        <Button
          className="sale__add"
          size="lg"
          onClick={onAdd}
          disabled={disabled || !selected}
          loading={busy}
        >
          {t('saleAddToInvoice')}
        </Button>
      </div>
    </section>
  );
}
