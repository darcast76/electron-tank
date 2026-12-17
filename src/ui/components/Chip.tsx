import type { ReactNode } from 'react';

/** Pulsante di scelta (canale, livello): selezionato = accento lime o testo invertito. */
export function Chip({
  selected,
  onClick,
  children,
  look = 'accent',
  className = 'text-[13px]',
  dot,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
  look?: 'accent' | 'inverse';
  className?: string;
  /** Classe Tailwind del colore del pallino (es. bg-casa). */
  dot?: string;
}) {
  const on =
    look === 'accent' ? 'bg-accent text-accent-ink border-accent' : 'bg-text text-bg border-text';
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`flex h-12 min-w-0 items-center justify-center gap-1.5 rounded-2xl border px-1 font-semibold ${
        selected ? on : 'bg-surface text-text border-border'
      } ${className}`}
    >
      {dot && (
        <span
          aria-hidden="true"
          className={`h-2 w-2 shrink-0 rounded-full ${selected ? 'bg-accent-ink' : dot}`}
        />
      )}
      <span className="truncate">{children}</span>
    </button>
  );
}
