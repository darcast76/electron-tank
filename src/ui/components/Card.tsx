import type { HTMLAttributes, ReactNode } from 'react';

type Tone = 'surface' | 'accent' | 'ok' | 'warn' | 'danger' | 'dashed';

const TONES: Record<Tone, string> = {
  surface: 'bg-surface border border-border',
  accent: 'bg-accent text-accent-ink',
  ok: 'bg-ok-bg',
  warn: 'bg-warn-bg',
  danger: 'bg-danger-bg',
  dashed: 'border border-dashed border-border2',
};

export function Card({
  tone = 'surface',
  className = '',
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { tone?: Tone; children: ReactNode }) {
  return (
    <div className={`rounded-[22px] p-4 ${TONES[tone]} ${className}`} {...rest}>
      {children}
    </div>
  );
}
