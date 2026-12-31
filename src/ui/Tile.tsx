export interface TileProps {
  label: string;
  /** سطر تاني صغير (الوحدة أو السعر الحالي). */
  hint?: string;
  selected?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

/**
 * بلاطة اختيار (خطة 10.3): نفس فكرة `Chip` بمساحة أكبر، للاختيار من شبكة
 * (الأصناف وأسعار اليوم). هدف اللمس `--tap-sale` والاختيار معلن بـ`aria-pressed`.
 */
export function Tile({ label, hint, selected = false, disabled = false, onSelect }: TileProps) {
  return (
    <button
      type="button"
      className={`tile ${selected ? 'tile--active' : ''}`.trim()}
      aria-pressed={selected}
      disabled={disabled}
      onClick={onSelect}
    >
      {/* «دفتر الذهب»: المختار باين بعلامة ✓ مش باللون بس. */}
      {selected ? (
        <span className="tile__check" aria-hidden="true">
          ✓
        </span>
      ) : null}
      <span className="tile__label">{label}</span>
      {hint ? <span className="tile__hint">{hint}</span> : null}
    </button>
  );
}
