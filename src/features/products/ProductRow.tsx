/**
 * صف الصنف (بند 6): الاسم والوحدة والسعر، وأسهم الترتيب فوق/تحت.
 *
 * الأسهم مش سحب: الشاشة عربية RTL، والسحب بيبقى اتجاهه ملتبس على الموبايل،
 * والزر هدفه واضح لقارئ الشاشة بـaria-label فيه اسم الصنف.
 */
import { Button } from '../../ui/Button';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import type { ProductRow as ProductRowData } from '../../data/repos/products';

export interface ProductRowProps {
  product: ProductRowData;
  index: number;
  count: number;
  /** حقل مقفول: فيه عملية مستنية موافقة المالك على الصف ده. */
  locked: boolean;
  busy: boolean;
  onMove: (direction: 'up' | 'down') => void;
  onEdit: () => void;
  /** فتح ورقة السعر: السعر نفسه هو الزر (طلب المستخدم، 2 يناير 2027). */
  onEditPrice: () => void;
  onToggleActive: () => void;
}

function unitLabel(unit: string): string {
  if (unit === 'kg') return t('unitKgLabel');
  if (unit === 'head') return t('unitHeadLabel');
  return t('unitPieceLabel');
}

export function ProductRow({
  product,
  index,
  count,
  locked,
  busy,
  onMove,
  onEdit,
  onEditPrice,
  onToggleActive,
}: ProductRowProps) {
  return (
    <li className={`product-row ${product.active ? '' : 'product-row--stopped'}`.trim()}>
      <div className="product-row__order">
        <button
          type="button"
          className="icon-btn"
          aria-label={t('productsMoveUpLabel', { name: product.name })}
          disabled={index === 0 || busy}
          onClick={() => onMove('up')}
        >
          <span aria-hidden="true">▲</span>
        </button>
        <button
          type="button"
          className="icon-btn"
          aria-label={t('productsMoveDownLabel', { name: product.name })}
          disabled={index === count - 1 || busy}
          onClick={() => onMove('down')}
        >
          <span aria-hidden="true">▼</span>
        </button>
      </div>

      <div className="product-row__main">
        <span className="product-row__name">{product.name}</span>
        <button
          type="button"
          className="product-row__price product-row__price--edit"
          aria-label={t('priceEditOpenLabel', { name: product.name })}
          disabled={busy || locked}
          onClick={onEditPrice}
        >
          {product.price > 0 ? (
            <>
              <MoneyText piastres={product.price} />
              <span className="product-row__price-unit">/ {unitLabel(product.unit)}</span>
            </>
          ) : (
            <span className="muted">{t('pricesNoOld')}</span>
          )}
          <span className="product-row__price-hint" aria-hidden="true">
            {t('priceEditAction')}
          </span>
        </button>
        <span className="product-row__meta">
          {/* الوحدة بقت جنب السعر نفسه («130 ج / كيلو»)، فالتاج هنا بقى للحالة
              بس — من غير تكرار (طلب المستخدم، 2 يناير 2027). */}
          {product.active ? null : <span className="tag tag--muted">{t('productsStopped')}</span>}
          {locked ? <span className="tag tag--warning">{t('productsReviewLocked')}</span> : null}
        </span>
      </div>

      <div className="product-row__actions">
        <Button
          variant="ghost"
          aria-label={t('productsEditLabel', { name: product.name })}
          disabled={busy}
          onClick={onEdit}
        >
          {t('productsEdit')}
        </Button>
        <Button
          variant={product.active ? 'secondary' : 'primary'}
          aria-label={
            product.active
              ? t('productsStopLabel', { name: product.name })
              : t('productsResumeLabel', { name: product.name })
          }
          disabled={busy}
          onClick={onToggleActive}
        >
          {product.active ? t('productsStop') : t('productsResume')}
        </Button>
      </div>
    </li>
  );
}
