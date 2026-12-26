/**
 * صف السعر (بند 7): خانة كبيرة للسعر الجديد، والسعر القديم جنبها.
 *
 * الخانة `dir="ltr"` عشان الرقم ما يتقلبش في RTL، و`inputMode="decimal"`
 * عشان كيبورد الأرقام على الموبايل. التحويل للقروش بيحصل في `domain/prices.ts`
 * مش هنا، والشاشة بتعرض سبب الرفض تحت الخانة نفسها.
 */
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import type { ProductRow } from '../../data/repos/products';

export interface PriceRowProps {
  product: ProductRow;
  value: string;
  error: string | null;
  /** مستني موافقة المالك: السعر مقفول لحد الحسم. */
  locked: boolean;
  disabled: boolean;
  /** الصنف اللي اتفتح من سجل العمليات: علامة بصرية بس. */
  highlighted: boolean;
  onChange: (value: string) => void;
}

export function PriceRow({
  product,
  value,
  error,
  locked,
  disabled,
  highlighted,
  onChange,
}: PriceRowProps) {
  const inputId = `price-${product.id}`;
  const errorId = `${inputId}-error`;
  return (
    <li
      className={`price-row ${locked ? 'price-row--locked' : ''} ${
        highlighted ? 'price-row--highlight' : ''
      }`.trim()}
    >
      <div className="price-row__head">
        <label className="price-row__name" htmlFor={inputId}>
          {product.name}
        </label>
        <span className="price-row__old">
          <span className="muted">{t('pricesOld')}</span>
          {product.price > 0 ? (
            <MoneyText piastres={product.price} />
          ) : (
            <span className="muted">{t('pricesNoOld')}</span>
          )}
        </span>
      </div>

      <div
        className={`price-row__input-wrap ${error ? 'price-row__input-wrap--error' : ''}`.trim()}
      >
        <input
          id={inputId}
          className="price-input"
          dir="ltr"
          inputMode="decimal"
          autoComplete="off"
          type="text"
          value={value}
          disabled={disabled || locked}
          aria-label={t('pricesFieldLabel', { name: product.name })}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
        <span className="price-row__unit" aria-hidden="true">
          {t('unitCurrency')}
        </span>
      </div>

      {locked ? <p className="price-row__note">{t('pricesReviewNote')}</p> : null}
      {error ? (
        <p className="field__error" id={errorId} role="alert">
          {error}
        </p>
      ) : null}
    </li>
  );
}
