/** فورم الصنف داخل الورقة السفلية (بند 6): الاسم والوحدة، والسعر للإنشاء بس. */
import { useState } from 'react';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Select } from '../../ui/Select';
import { t } from '../../i18n/ar';
import { parsePrice, priceInputValue } from '../../domain/prices';
import { PRODUCT_UNITS, type ProductUnit } from '../../domain/products';

export interface ProductFormValues {
  name: string;
  unit: ProductUnit;
  /** null = مفيش سعر (اختياري في الإنشاء). */
  price: number | null;
}

export interface ProductFormProps {
  mode: 'create' | 'edit';
  initial: { name: string; unit: ProductUnit; price: number };
  busy: boolean;
  error: string | null;
  onSubmit: (values: ProductFormValues) => void;
  onCancel: () => void;
}

function unitLabel(unit: ProductUnit): string {
  if (unit === 'kg') return t('unitKgLabel');
  if (unit === 'head') return t('unitHeadLabel');
  return t('unitPieceLabel');
}

export function ProductForm({ mode, initial, busy, error, onSubmit, onCancel }: ProductFormProps) {
  const [name, setName] = useState(initial.name);
  const [unit, setUnit] = useState<ProductUnit>(initial.unit);
  const [price, setPrice] = useState(initial.price > 0 ? priceInputValue(initial.price) : '');
  const [problems, setProblems] = useState<{ name?: string; price?: string }>({});

  const options = PRODUCT_UNITS.map((value) => ({ value, label: unitLabel(value) }));

  function submit() {
    const next: { name?: string; price?: string } = {};
    if (name.trim() === '') next.name = t('productsNameError');
    let piastres: number | null = null;
    if (mode === 'create' && price.trim() !== '') {
      const parsed = parsePrice(price);
      if (!parsed.ok) next.price = t('productsPriceError');
      else piastres = parsed.piastres;
    }
    setProblems(next);
    if (next.name || next.price) return;
    onSubmit({ name: name.trim(), unit, price: piastres });
  }

  return (
    <form
      className="form"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Field
        label={t('productsName')}
        value={name}
        autoComplete="off"
        onChange={(value) => setName(value)}
        {...(problems.name ? { error: problems.name } : {})}
      />
      <Select
        label={t('productsUnit')}
        value={unit}
        options={options}
        onChange={(value) => {
          if (value === 'kg' || value === 'piece' || value === 'head') setUnit(value);
        }}
      />
      {unit === 'head' ? <p className="muted">{t('unitHeadHint')}</p> : null}
      {mode === 'create' ? (
        <Field
          label={t('productsPriceOptional')}
          value={price}
          numeric
          inputMode="decimal"
          autoComplete="off"
          onChange={(value) => setPrice(value)}
          {...(problems.price ? { error: problems.price } : {})}
        />
      ) : null}
      {mode === 'create' ? <p className="muted">{t('productsPriceHint')}</p> : null}
      {error ? <p className="field__error">{error}</p> : null}
      <div className="row">
        <Button type="submit" loading={busy}>
          {t('productsSave')}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          {t('productsCancel')}
        </Button>
      </div>
    </form>
  );
}
