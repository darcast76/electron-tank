import { useId, type ReactNode } from 'react';

/** Campo numerico grande dei mockup (odometro, kWh, costo). */
export function NumberField({
  label,
  value,
  onChange,
  suffix,
  prefix,
  hint,
  error,
  inputMode = 'decimal',
  placeholder,
  size = 'lg',
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  suffix?: string;
  prefix?: string;
  hint?: ReactNode;
  error?: string;
  inputMode?: 'decimal' | 'numeric';
  placeholder?: string;
  size?: 'lg' | 'md';
  autoFocus?: boolean;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const big = size === 'lg' ? 'text-4xl' : 'text-2xl';
  return (
    <div
      className={`flex flex-col gap-1 rounded-[22px] border bg-surface px-4 py-3.5 ${
        error ? 'border-danger' : 'border-border'
      }`}
    >
      <label htmlFor={id} className="text-xs font-semibold text-muted">
        {label}
      </label>
      <div className="flex items-baseline gap-2">
        {prefix && <span className={`font-display ${big} font-semibold`}>{prefix}</span>}
        <input
          id={id}
          inputMode={inputMode}
          autoComplete="off"
          autoFocus={autoFocus}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={hint || error ? hintId : undefined}
          className={`w-full min-w-0 border-0 bg-transparent p-0 font-display ${big} font-semibold tracking-tight text-text outline-none placeholder:text-border2`}
        />
        {suffix && <span className="text-[15px] font-semibold text-muted">{suffix}</span>}
      </div>
      {(error || hint) && (
        <span
          id={hintId}
          className={`text-xs font-semibold ${error ? 'text-danger' : 'text-accent-text'}`}
        >
          {error ?? hint}
        </span>
      )}
    </div>
  );
}
