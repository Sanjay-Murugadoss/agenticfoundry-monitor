import React from 'react';
import { Inbox } from 'lucide-react';

export function EmptyState({
  title,
  description,
  icon,
  action,
}: {
  title: string;
  description: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="af-card flex flex-col items-center justify-center p-8 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-[var(--bd)] bg-[var(--card2)] text-[var(--brand)]">
        {icon || <Inbox className="h-5 w-5" />}
      </div>
      <h3 className="text-sm font-semibold text-[var(--tx)]">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-[var(--mut)]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
