/**
 * ورقة «صنف حرّ» (0094): بيع حاجة مش مسجّلة في الأصناف من غير ما تتحوّل لصنف
 * دائم في الكتالوج.
 *
 * الاسم بيكتبه الكاشير، والسطر بيتخزن بـ`product_id` فاضي والاسم في
 * `name_snapshot` — فالإيصال والتقارير بيعرضوه زي أي سطر تاني. مفيش سعر مرجعي،
 * فالسعر اللي في الورقة هو سعر السطر.
 *
 * الاقتراحات: آخر 10 أسماء حرة استُخدمت في المحل (من القاعدة المحلية)، عشان
 * تكرار نفس الاسم ما يحتاجش كتابة كل مرة.
 */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Field } from '../../ui/Field';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import { parseMoneyInput } from '../../domain/amount-input';
import { parseQtyInput, type Unit } from '../../domain/sale';
import { NAME_MAX, PRICE_MAX, PRICE_MIN } from '../../data/ops/limits';
import type { FreeLineInput } from './use-add-free-line';

export interface SaleFreeItemSheetProps {
  open: boolean;
  suggestions: string[];
  busy: boolean;
  onClose: () => void;
  /** بيرجع `true` لو السطر اتضاف — الشاشة بتقفل الورقة ساعتها. */
  onAdd: (input: FreeLineInput) => Promise<boolean>;
}

type UnitLabel = 'saleFreeUnitKg' | 'saleFreeUnitPiece' | 'saleFreeUnitHead';

const UNIT_OPTIONS: { unit: Unit; label: UnitLabel }[] = [
  { unit: 'piece', label: 'saleFreeUnitPiece' },
  { unit: 'kg', label: 'saleFreeUnitKg' },
  { unit: 'head', label: 'saleFreeUnitHead' },
];

export function SaleFreeItemSheet({
  open,
  suggestions,
  busy,
  onClose,
  onAdd,
}: SaleFreeItemSheetProps) {
  const [name, setName] = useState('');
  const [unit, setUnit] = useState<Unit>('piece');
  const [qtyText, setQtyText] = useState('1');
  const [priceText, setPriceText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  // كل فتحة ورقة بتبدأ فاضية: الاسم القديم ما يتكررش على سطر جديد بالغلط.
  useEffect(() => {
    if (!open) return;
    setName('');
    setUnit('piece');
    setQtyText('1');
    setPriceText('');
    setProblem(null);
  }, [open]);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setProblem(t('saleFreeNameRequired'));
      return;
    }
    if (trimmed.length > NAME_MAX) {
      setProblem(t('saleFreeNameLong'));
      return;
    }
    const qty = parseQtyInput(qtyText, unit);
    if (!qty.ok) {
      setProblem(t('saleFreeQtyBad'));
      return;
    }
    const money = parseMoneyInput(priceText);
    if (!money.ok || money.piastres < PRICE_MIN || money.piastres > PRICE_MAX) {
      setProblem(t('saleFreePriceBad'));
      return;
    }
    setProblem(null);
    await onAdd({ name: trimmed, unit, qty: qty.qty, price: money.piastres });
  };

  return (
    <Sheet
      open={open}
      title={t('saleFreeItemTitle')}
      onClose={onClose}
      footer={
        <Button onClick={() => void submit()} loading={busy} disabled={busy}>
          {t('saleFreeAdd')}
        </Button>
      }
    >
      <p className="field__label">{t('saleFreeItemHint')}</p>
      <Field
        label={t('saleFreeName')}
        placeholder={t('saleFreeNamePlaceholder')}
        value={name}
        onChange={setName}
        maxLength={NAME_MAX}
      />
      {suggestions.length > 0 ? (
        <div>
          <span className="field__label">{t('saleFreeSuggestions')}</span>
          <div className="row">
            {suggestions.map((suggestion) => (
              <Chip
                key={suggestion}
                active={suggestion === name.trim()}
                onClick={() => setName(suggestion)}
              >
                {suggestion}
              </Chip>
            ))}
          </div>
        </div>
      ) : null}
      <div>
        <span className="field__label">{t('saleFreeUnit')}</span>
        <div className="row">
          {UNIT_OPTIONS.map((option) => (
            <Chip
              key={option.unit}
              active={unit === option.unit}
              onClick={() => setUnit(option.unit)}
            >
              {t(option.label)}
            </Chip>
          ))}
        </div>
      </div>
      <Field label={t('saleFreeQty')} numeric value={qtyText} onChange={setQtyText} />
      <Field
        label={t('saleFreePrice')}
        numeric
        decimal
        value={priceText}
        onChange={setPriceText}
      />
      {problem ? (
        <p className="field__error" role="alert">
          {problem}
        </p>
      ) : null}
    </Sheet>
  );
}
