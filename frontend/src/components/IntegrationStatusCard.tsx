import React from 'react';
import { StatusBadge } from './StatusBadge';

export interface IntegrationItem {
  key: string;
  name: string;
  category: string;
  enabled: boolean;
  status: string;
  endpointUrl?: string | null;
  configSummary?: string | null;
}

export function IntegrationStatusCard({
  item,
  onToggle,
}: {
  item: IntegrationItem;
  onToggle?: (key: string, nextEnabled: boolean) => void;
}) {
  return (
    <div className="af-card flex items-start justify-between gap-3 p-4">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-[var(--tx)]">{item.name}</span>
          <StatusBadge status={item.status} />
        </div>
        <div className="mt-1 text-xs uppercase tracking-wider text-[var(--mut)]">{item.category}</div>
        {item.configSummary && <p className="mt-1.5 text-xs text-[var(--mut)]">{item.configSummary}</p>}
        {item.endpointUrl && (
          <p className="mt-1 truncate font-mono text-[11px] text-[var(--brand)]">{item.endpointUrl}</p>
        )}
      </div>
      {onToggle && (
        <button
          type="button"
          onClick={() => onToggle(item.key, !item.enabled)}
          className="shrink-0 rounded-lg border border-[var(--bd)] bg-[var(--card2)] px-3 py-1.5 text-xs font-semibold text-[var(--tx)] hover:border-[var(--brand)]"
        >
          {item.enabled ? 'Disable' : 'Enable'}
        </button>
      )}
    </div>
  );
}
