/**
 * عمود الإدخال في شاشة البيع: صنف بقايمة منسدلة، كمية بـ−/+، سعر والوحدة
 * جوّاه، وزر «إضافة للفاتورة» جوه نفس مربع الحقول.
 *
 * مفيش مبدّل «بالوزن/بالمبلغ» (قرار المستخدم، 1 يناير 2027): الوحدة بتيجي من
 * الصنف نفسه (كجم/عدد/رأس)، والكمية هي اللي بتتكتب. مكان المبدّل بقى مؤشر
 * الفاتورة الحالية («فاتورة 1»).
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

export interface SaleEntryColumnProps {
  products: ProductRow[];
  selected: ProductRow | null;
  onSelect: (product: ProductRow) => void;
  qtyText: string;
  onQtyText: (text: string) => void;
  onStep: (delta: number) => void;
  onAdd: () => void;
  /** +1 ذبح: بيضيف سطر بكمية 1 للصنف الجاهز بدل ما يختاره بس. */
  onAddHead: () => void;
  busy: boolean;
  locked: boolean;
  headProduct: ProductRow | null;
  /** رقم الفاتورة المعروضة في اليوم — «فاتورة 1» مكان مبدّل الوزن/المبلغ. */
  invoiceNo: string | null;
  /** سبب منع الإضافة (سعر صفر أو رفض من السيرفر) — بيتعرض أحمر تحت الزرار. */
  rejectText: string | null;
  /** لما السبب يكون سعر ناقص: فتح ورقة السعر للصنف المختار. */
  onFixPrice: (() => void) | null;
  /** تعديل سعر الصنف المختار من غير الخروج من الشاشة (2 يناير 2027). */
  onEditPrice: (() => void) | null;
}

export function SaleEntryColumn({
  products,
  selected,
  onSelect,
  qtyText,
  onQtyText,
  onStep,
  onAdd,
  onAddHead,
  busy,
  locked,
  headProduct,
  invoiceNo,
  rejectText,
  onFixPrice,
  onEditPrice,
}: SaleEntryColumnProps) {
  const disabled = busy || locked;
  const labelId = useId();
  const qtyLabelId = useId();
  const saleProducts = products.filter((product) => product.unit !== 'head');

  return (
    <section className="sale__entry" aria-label={t('saleProduct')}>
      {invoiceNo ? (
        <p className="sale__invoice-chip">{t('saleInvoiceNo', { no: invoiceNo })}</p>
      ) : null}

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
          </div>
        </div>

        {/* سعر الصنف المختار وتعديله جنبه على طول: «سعر الكيلو 130 ج — تعديل»
            عشان الوحدة تبان واضحة والسعر ما يبانش سعر قطعة (طلب المستخدم،
            2 يناير 2027). */}
        {selected ? (
          <div className="sale__price-line">
            <span className="sale__price-line-label">
              {t('salePricePerUnit', { unit: unitLabel(selected.unit) })}
            </span>
            <MoneyText piastres={selected.price} />
            {onEditPrice ? (
              <button
                type="button"
                className="sale__price-edit"
                onClick={onEditPrice}
                disabled={disabled || !selected}
                aria-label={
                  selected ? t('priceEditOpenLabel', { name: selected.name }) : t('saleLinePrice')
                }
              >
                {t('priceEditAction')}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* مربع واحد: الكمية وجوّاه زر الإضافة. السعر وتعديله فوق جنب الصنف
          المختار (طلب المستخدم، 2 يناير 2027). */}
      <div className="sale__entry-line">
        <div className="sale__field">
          <span className="sale__label" id={qtyLabelId}>
            {t('saleQtyWithUnit', { unit: unitLabel(selected?.unit ?? 'kg') })}
          </span>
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

        <Button
          className="sale__add"
          onClick={onAdd}
          disabled={disabled || !selected || rejectText !== null}
          loading={busy}
        >
          {t('saleAddToInvoice')}
        </Button>

        {rejectText ? (
          <div className="sale__reject" role="alert">
            <span>{rejectText}</span>
            {onFixPrice ? (
              <Button variant="secondary" onClick={onFixPrice}>
                {t('saleAddPrice')}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
