/**
 * عمود الإدخال في شاشة البيع (بند 6): شريط الأصناف، مبدّل الوزن/المبلغ،
 * بطاقة الإدخال، ولوحة الأرقام. عرض بس — الحالة والكتابة في `SaleScreen`.
 */
import { MoneyText } from '../../ui/MoneyText';
import { Numpad } from '../../ui/Numpad';
import type { NumpadKey, NumpadState } from '../../ui/numpad-state';
import { t } from '../../i18n/ar';
import type { ProductRow } from '../../data/repos/products';

export type SaleMode = 'weight' | 'amount';

export interface SaleEntryColumnProps {
  products: ProductRow[];
  selected: ProductRow | null;
  onSelect: (product: ProductRow) => void;
  mode: SaleMode;
  onMode: (mode: SaleMode) => void;
  numpad: NumpadState;
  onPress: (key: NumpadKey) => void;
  onAdd: () => void;
  /** +1 ذبح: بيضيف سطر بكمية 1 للصنف الجاهز بدل ما يختاره بس. */
  onAddHead: () => void;
  /** «صنف حرّ» (0094): بيفتح ورقة الاسم والوحدة والسعر — مش بيغيّر الشاشة. */
  onOpenFree: () => void;
  busy: boolean;
  locked: boolean;
  headProduct: ProductRow | null;
}

export function SaleEntryColumn({
  products,
  selected,
  onSelect,
  mode,
  onMode,
  numpad,
  onPress,
  onAdd,
  onAddHead,
  onOpenFree,
  busy,
  locked,
  headProduct,
}: SaleEntryColumnProps) {
  const entryLabel =
    mode === 'weight'
      ? `${t('saleEntryLabel')} (${selected?.unit === 'kg' ? 'كجم' : 'عدد'})`
      : t('saleAmountLabel');

  return (
    <section className="sale__entry">
      <div className="sale__strip" aria-label={t('saleProductStrip')}>
        {products.length === 0 ? (
          <span className="sale__strip-empty">{t('saleNoProducts')}</span>
        ) : (
          products
            .filter((product) => product.unit !== 'head')
            .map((product) => (
              <button
                key={product.id}
                type="button"
                className={`sale__chip ${selected?.id === product.id ? 'sale__chip--active' : ''}`.trim()}
                onClick={() => onSelect(product)}
              >
                {product.name}
              </button>
            ))
        )}
        {headProduct ? (
          <button type="button" className="sale__chip sale__chip--head" onClick={() => onAddHead()}>
            {t('saleAddHead')}
          </button>
        ) : null}
        <button
          type="button"
          className="sale__chip sale__chip--free"
          onClick={() => onOpenFree()}
          disabled={busy || locked}
        >
          {t('saleFreeItem')}
        </button>
      </div>

      <div className="sale__mode" role="group">
        <button
          type="button"
          className={mode === 'weight' ? 'is-active' : ''}
          onClick={() => onMode('weight')}
        >
          {t('saleByWeight')}
        </button>
        <button
          type="button"
          className={mode === 'amount' ? 'is-active' : ''}
          onClick={() => onMode('amount')}
        >
          {t('saleByAmount')}
        </button>
      </div>

      <div className="sale__entry-card">
        <span className="sale__entry-name">{selected?.name ?? '—'}</span>
        <span className="sale__entry-price">
          <MoneyText piastres={selected?.price ?? 0} suffix="/ كجم" />
        </span>
        <span className="sale__entry-label">{entryLabel}</span>
        <output className="sale__entry-value">
          <bdi dir="ltr">{numpad.text || '0'}</bdi>
        </output>
      </div>

      <Numpad
        state={numpad}
        onPress={onPress}
        onEnter={onAdd}
        enterLabel={t('saleAddLine')}
        disabled={busy || locked || !selected}
      />
    </section>
  );
}
