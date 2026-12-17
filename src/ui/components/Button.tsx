import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'inverse';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-accent-ink font-bold',
  secondary: 'bg-surface text-text border border-border font-semibold',
  ghost: 'bg-transparent text-text font-semibold',
  danger: 'bg-danger-bg text-danger font-semibold',
  inverse: 'bg-text text-bg font-bold',
};

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: 'md' | 'lg';
  children: ReactNode;
}) {
  const height =
    size === 'lg' ? 'h-14 text-base rounded-[18px]' : 'h-11 text-sm rounded-[14px] px-4';
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 ${height} ${VARIANTS[variant]} disabled:opacity-50 ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
