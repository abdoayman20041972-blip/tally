import type { ReactNode } from 'react';

export interface ChipProps {
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
  ariaLabel?: string;
}

/** اختيار من مجموعة (خطة 10.3): حالة نشطة واضحة، وارتفاع هدف لمس كافي. */
export function Chip({ active = false, onClick, children, ariaLabel }: ChipProps) {
  return (
    <button
      type="button"
      className={`chip ${active ? 'chip--active' : ''}`.trim()}
      aria-pressed={active}
      aria-label={ariaLabel}
      onClick={onClick}
    >
      {/* «دفتر الذهب»: المختار باين بعلامة ✓ مش باللون بس. */}
      {active ? <span aria-hidden="true">✓</span> : null}
      {children}
    </button>
  );
}
