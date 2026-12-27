/**
 * سطور الفاتورة في شاشة التعديل (بند 5): كمية/سعر/شيل، ووحدة السطر، وإضافة
 * سطر من الأصناف. اتفرزت من `EditSalePage` عشان الملف يفضل تحت حد الـ300 سطر.
 */
import { useState } from 'react';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { MoneyText } from '../../ui/MoneyText';
import { Select } from '../../ui/Select';
import { t } from '../../i18n/ar';
import { moneyInputText, parseMoneyInput } from '../../domain/amount-input';
import type { Unit } from '../../domain/edit';
import type { ProductRow } from '../../data/repos/products';
import type { LineDraft } from './useEditSale';

export interface EditLinesCardProps {
  lines: LineDraft[];
  products: ProductRow[];
  locked: boolean;
  lineTotalOf: (unit: Unit, qty: number, price: number) => number;
  onSetLine: (lineId: string, patch: Partial<LineDraft>) => void;
  onAddLine: (draft: LineDraft) => void;
}

export function EditLinesCard({
  lines,
  products,
  locked,
  lineTotalOf,
  onSetLine,
  onAddLine,
}: EditLinesCardProps) {
  const [productId, setProductId] = useState('');
  return (
    <section className="card">
      <ul className="edit-lines">
        {lines.map((line) => (
          <li key={line.lineId} className={`edit-line ${line.removed ? 'is-removed' : ''}`}>
            <span className="edit-line__name">{line.name}</span>
            <span className="edit-line__unit">
              {line.unit === 'kg' ? t('unitKg') : t('unitPieceLabel')}
            </span>
            <Field
              label={t('editQty')}
              value={String(line.qty)}
              numeric
              disabled={locked || line.removed}
              onChange={(value) => {
                // (ل-15) الكمية بالجرام: `Number(value) || 0` كان بيحوّل أي إدخال
                // مش رقمي لصفر بصمت؛ بناخد الأرقام بس.
                const digits = value.replace(/[^0-9]/g, '');
                onSetLine(line.lineId, { qty: digits === '' ? 0 : Number(digits) });
              }}
            />
            <Field
              label={t('editPrice')}
              value={moneyInputText(line.price)}
              numeric
              disabled={locked || line.removed}
              onChange={(value) => {
                const parsed = parseMoneyInput(value);
                if (parsed.ok) onSetLine(line.lineId, { price: parsed.piastres });
              }}
            />
            <span className="edit-line__total">
              <MoneyText piastres={lineTotalOf(line.unit, line.qty, line.price)} />
            </span>
            <Button
              variant={line.removed ? 'ghost' : 'danger'}
              disabled={locked}
              onClick={() => onSetLine(line.lineId, { removed: !line.removed })}
            >
              {line.removed ? t('editUndo') : t('editRemove')}
            </Button>
          </li>
        ))}
      </ul>
      {!locked ? (
        <Select
          label={t('editAddLine')}
          value={productId}
          onChange={(value) => {
            setProductId('');
            const product = products.find((item) => item.id === value);
            if (!product) return;
            onAddLine({
              lineId: crypto.randomUUID(),
              productId: product.id,
              name: product.name,
              unit: product.unit as Unit,
              qty: product.unit === 'kg' ? 1000 : 1,
              price: product.price,
              originalPrice: product.price,
              removed: false,
            });
          }}
          options={products.map((item) => ({ value: item.id, label: item.name }))}
        />
      ) : null}
    </section>
  );
}
