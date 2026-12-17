import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from './Button';

/** Finestra di conferma modale (avvisi fuori scala, eliminazione). */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = 'Annulla',
  danger,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      if (typeof d.showModal === 'function') d.showModal();
      else d.setAttribute('open', '');
    }
    if (!open && d.open) {
      if (typeof d.close === 'function') d.close();
      else d.removeAttribute('open');
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="confirm-title"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="m-auto w-[min(92vw,380px)] rounded-[24px] border border-border bg-surface p-5 text-text backdrop:bg-black/50"
    >
      <h2 id="confirm-title" className="m-0 mb-2 font-display text-xl font-bold">
        {title}
      </h2>
      <div className="mb-5 text-sm text-muted">{children}</div>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} className="px-4">
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
