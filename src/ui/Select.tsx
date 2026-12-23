import { useId, useState, type KeyboardEvent } from 'react';
import { isSelectKey, nextActiveIndex } from './select-state';
import { t } from '../i18n/ar';

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps {
  label: string;
  /** null = مفيش اختيار، والنص بيبقى `placeholder`. */
  value: string | null;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  hint?: string;
}

/**
 * قايمة اختيار من `ui/` — بديل قايمة النظام الأصلية (خطة 10.3: ممنوع أي عنصر
 * من شكل النظام). زرار بيفتح `role="listbox"`، وحركة الأسهم والـHome/End
 * في `select-state.ts` عشان تتختبر لوحدها.
 */
export function Select({
  label,
  value,
  options,
  onChange,
  placeholder,
  disabled = false,
  hint,
}: SelectProps) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const labelId = useId();
  const listId = useId();
  const selected = options.find((option) => option.value === value) ?? null;

  function openList() {
    const index = options.findIndex((option) => option.value === value);
    setActive(index);
    setOpen(true);
  }

  function choose(index: number) {
    const option = options[index];
    if (!option) return;
    onChange(option.value);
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
    if (!isSelectKey(event.key)) return;
    const key = event.key;
    event.preventDefault();
    if (!open) openList();
    setActive((current) => nextActiveIndex(current, options.length, key));
  }

  return (
    <div className="select">
      <span className="field__label" id={labelId}>
        {label}
      </span>
      <button
        type="button"
        className="select__trigger"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-labelledby={labelId}
        aria-haspopup="listbox"
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
      >
        <span className={selected ? 'select__value' : 'select__placeholder'}>
          {selected ? selected.label : (placeholder ?? t('selectPlaceholder'))}
        </span>
        <span className="select__chevron" aria-hidden="true">
          ⌄
        </span>
      </button>
      {open ? (
        <ul className="select__list" role="listbox" id={listId} aria-labelledby={labelId}>
          {options.map((option, index) => (
            <li key={option.value}>
              <button
                type="button"
                role="option"
                aria-selected={option.value === value}
                className={`select__option ${index === active ? 'select__option--active' : ''}`.trim()}
                onClick={() => choose(index)}
              >
                {option.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {hint ? <span className="field__label">{hint}</span> : null}
    </div>
  );
}
