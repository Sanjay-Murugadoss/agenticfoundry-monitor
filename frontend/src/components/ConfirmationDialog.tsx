import React from 'react';

export function ConfirmationDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="af-card w-full max-w-md p-5 shadow-2xl">
        <h3 id="confirm-dialog-title" className="text-base font-bold text-[var(--tx)]">
          {title}
        </h3>
        <p className="mt-2 text-sm text-[var(--mut)]">{message}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-[var(--bd)] bg-[var(--card2)] px-3.5 py-2 text-xs font-semibold text-[var(--tx)] hover:border-[var(--brand)]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-lg px-3.5 py-2 text-xs font-semibold text-white"
            style={{ backgroundColor: destructive ? 'var(--bad)' : 'var(--brand)' }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
