/**
 * حقل الصنف في شاشة البيع (الاتجاه 1): خانة كبيرة بقايمة منسدلة تحتها.
 *
 * الشكل من الموك-أب المعتمد: الاسم في الخانة، وفي القايمة كل صنف بجانبه سعره
 * ووحدته، والمختار عليه ✓ وخلفية مختارة (حالة مش لون بس — نظام التصميم).
 *
 * الحركة من `ui/select-state.ts` (نفس حركة `Select`)، والحالة هنا محلية: مفتوح
 * ومين الصف النشط للكيبورد. الاختيار بيروح لصاحب الشاشة.
 */
import { useId, useState, type KeyboardEvent } from 'react';
import { isSelectKey, nextActiveIndex } from '../../ui/select-state';
import { t } from '../../i18n/ar';
import { formatMoney } from '../../domain/money';
import type { ProductRow } from '../../data/repos/products';
import { unitLabel } from './unit-label';

export interface ProductPickerProps {
  products: ProductRow[];
  selected: ProductRow | null;
  onSelect: (product: ProductRow) => void;
  /** معرّف ليبل الحقل الظاهر فوق الخانة (الاسم بيتوصل منه). */
  labelId: string;
  disabled?: boolean;
}

export function ProductPicker({
  products,
  selected,
  onSelect,
  labelId,
  disabled = false,
}: ProductPickerProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();

  function openList() {
    const index = products.findIndex((product) => product.id === selected?.id);
    setActive(index);
    setOpen(true);
  }

  function choose(index: number) {
    const product = products[index];
    if (!product) return;
    onSelect(product);
    setOpen(false);
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (event.key === 'Escape') {
      setOpen(false);
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (open) choose(active);
      else openList();
      return;
    }
    const key = event.key;
    if (!isSelectKey(key)) return;
    event.preventDefault();
    if (!open) openList();
    setActive((current) => nextActiveIndex(current, products.length, key));
  }

  return (
    <div className="picker">
      <button
        type="button"
        className="picker__trigger"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-labelledby={labelId}
        aria-haspopup="listbox"
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
      >
        <span className={`picker__value${selected ? '' : ' picker__value--empty'}`}>
          {selected ? selected.name : t('salePickProduct')}
        </span>
        <span className="picker__chevron" aria-hidden="true">
          ⌃
        </span>
      </button>

      {open ? (
        <ul className="picker__list" role="listbox" id={listId} aria-labelledby={labelId}>
          {products.map((product, index) => {
            const isSelected = product.id === selected?.id;
            return (
              <li key={product.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  className={`picker__option${index === active ? ' picker__option--active' : ''}`}
                  onClick={() => choose(index)}
                >
                  <span className="picker__name">{product.name}</span>
                  <span className="picker__meta">
                    {isSelected ? (
                      <span className="picker__check" aria-hidden="true">
                        ✓
                      </span>
                    ) : null}
                    <bdi dir="ltr">{formatMoney(product.price)}</bdi>
                    <span className="picker__slash" aria-hidden="true">
                      /
                    </span>
                    {unitLabel(product.unit)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
