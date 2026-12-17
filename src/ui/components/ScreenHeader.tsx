import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { BackIcon } from './icons';

export function ScreenHeader({
  title,
  subtitle,
  backTo,
  right,
}: {
  title: string;
  subtitle?: ReactNode;
  backTo?: string;
  right?: ReactNode;
}) {
  return (
    <header className="flex min-h-12 items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {backTo && (
          <Link
            to={backTo}
            aria-label="Indietro"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] border border-border bg-surface"
          >
            <BackIcon size={20} />
          </Link>
        )}
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1 className="m-0 font-display text-[26px] font-bold leading-tight tracking-tight">
            {title}
          </h1>
          {subtitle && <span className="text-xs text-muted">{subtitle}</span>}
        </div>
      </div>
      {right}
    </header>
  );
}
