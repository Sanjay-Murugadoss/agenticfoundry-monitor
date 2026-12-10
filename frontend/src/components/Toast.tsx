import React from 'react';

export interface ToastItem {
  id: string;
  message: string;
  type?: 'info' | 'error' | 'success';
}

export function ToastStack({ items, onDismiss }: { items: ToastItem[]; onDismiss: (id: string) => void }) {
  if (!items.length) return null;
  return (
    <div className="fixed bottom-4 right-4 z-50 space-y-2 max-w-xs">
      {items.slice(0, 3).map((t) => (
        <div
          key={t.id}
          onClick={() => onDismiss(t.id)}
          className={`af-card px-3.5 py-2.5 text-xs cursor-pointer shadow-lg ${
            t.type === 'error'
              ? 'border-[var(--bad)]/40 text-[var(--bad)]'
              : t.type === 'success'
              ? 'border-[var(--ok)]/40 text-[var(--ok)]'
              : 'text-[var(--tx)]'
          }`}
        >
          {t.message}
        </div>
      ))}
    </div>
  );
}
