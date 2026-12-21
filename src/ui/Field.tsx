import type { ChangeEvent, InputHTMLAttributes } from 'react';

export interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  label: string;
  error?: string;
  onChange?: (value: string) => void;
  numeric?: boolean;
}

/** مدخل نص/رقم (خطة 10.3): الأرقام LTR دايماً. */
export function Field({ label, error, onChange, numeric = false, id, ...rest }: FieldProps) {
  const fieldId = id ?? `field-${label.replace(/\s+/g, '-')}`;
  return (
    <label className="field" htmlFor={fieldId}>
      <span className="field__label">{label}</span>
      <input
        id={fieldId}
        className={`field__input ${numeric ? 'field__input--numeric' : ''}`.trim()}
        dir={numeric ? 'ltr' : undefined}
        inputMode={numeric ? 'numeric' : undefined}
        onChange={(event: ChangeEvent<HTMLInputElement>) => onChange?.(event.target.value)}
        {...rest}
      />
      {error ? (
        <span className="field__error" role="alert">
          {error}
        </span>
      ) : null}
    </label>
  );
}
