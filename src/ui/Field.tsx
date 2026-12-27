import { useId, type ChangeEvent, type InputHTMLAttributes } from 'react';

export interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  label: string;
  error?: string;
  onChange?: (value: string) => void;
  numeric?: boolean;
  /** أرقام بكسور (كيلو/وزن): كيبورد بعلامة عشرية بدل الأرقام الصحيحة. */
  decimal?: boolean;
}

/** مدخل نص/رقم (خطة 10.3): الأرقام LTR دايماً. */
export function Field({
  label,
  error,
  onChange,
  numeric = false,
  decimal = false,
  id,
  ...rest
}: FieldProps) {
  // useId بيدي معرّف فريد لكل حقل، فمش بيتكرر مع ليبل عربي متكرر.
  const generatedId = useId();
  const fieldId = id ?? `field-${generatedId}`;
  return (
    <label className="field" htmlFor={fieldId}>
      <span className="field__label">{label}</span>
      <input
        id={fieldId}
        className={`field__input ${numeric ? 'field__input--numeric' : ''}`.trim()}
        dir={numeric ? 'ltr' : undefined}
        inputMode={decimal ? 'decimal' : numeric ? 'numeric' : undefined}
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

/** مدخل إيميل: كيبورد إيميل + تعبئة تلقائية + LTR (خطة 10.3). */
export function EmailField(rest: Omit<FieldProps, 'numeric' | 'type'>) {
  return <Field type="email" inputMode="email" autoComplete="email" dir="ltr" {...rest} />;
}
