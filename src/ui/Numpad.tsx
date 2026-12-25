/**
 * لوحة أرقام شاشة البيع (المرحلة 3، بند 6): مفاتيح 56–64px، وأرقام لاتينية
 * LTR جوه RTL. الحالة في `numpad-state.ts` (نقية ومختبرة)، والمكوّن عرض بس.
 */
import type { NumpadKey } from './numpad-state';
import { displayText, type NumpadState } from './numpad-state';
import { t } from '../i18n/ar';

const KEYS: NumpadKey[][] = [
  ['7', '8', '9'],
  ['4', '5', '6'],
  ['1', '2', '3'],
  ['.', '0', 'back'],
];

export interface NumpadProps {
  state: NumpadState;
  onPress: (key: NumpadKey) => void;
  /** مفتاح الإضافة (Enter) — بيبقى في آخر صف لو الشاشة عايزة. */
  onEnter?: () => void;
  enterLabel?: string;
  disabled?: boolean;
}

export function Numpad({ state, onPress, onEnter, enterLabel, disabled = false }: NumpadProps) {
  return (
    <div className="numpad" role="group" aria-label={t('saleNumpad')}>
      <output className="numpad__display" aria-live="polite">
        <bdi dir="ltr">{displayText(state)}</bdi>
      </output>
      <div className="numpad__grid">
        {KEYS.flat().map((key) => (
          <button
            key={key}
            type="button"
            className={`numpad__key ${key === 'back' ? 'numpad__key--action' : ''}`.trim()}
            onClick={() => onPress(key)}
            disabled={disabled}
            aria-label={key === 'back' ? t('numpadBack') : key}
          >
            {key === 'back' ? '⌫' : key === '.' ? '٫' : key}
          </button>
        ))}
        <button
          type="button"
          className="numpad__key numpad__key--clear"
          onClick={() => onPress('clear')}
          disabled={disabled}
        >
          {t('numpadClear')}
        </button>
        {onEnter ? (
          <button
            type="button"
            className="numpad__key numpad__key--enter"
            onClick={onEnter}
            disabled={disabled}
          >
            {enterLabel ?? t('saleAddLine')}
          </button>
        ) : null}
      </div>
    </div>
  );
}
