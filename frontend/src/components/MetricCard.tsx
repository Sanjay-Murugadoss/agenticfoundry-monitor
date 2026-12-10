import React from 'react';
import { MetricTooltip } from './MetricTooltip';

export interface MetricCardProps {
  label: string;
  value: React.ReactNode;
  sublabel?: React.ReactNode;
  tooltip?: string;
  icon?: React.ReactNode;
  accentColor?: string;
  delta?: number;
  onClick?: () => void;
}

export function MetricCard({
  label,
  value,
  sublabel,
  tooltip,
  icon,
  accentColor = 'var(--brand)',
  delta,
  onClick,
}: MetricCardProps) {
  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => e.key === 'Enter' && onClick() : undefined}
      className={`af-card p-4 transition-all ${onClick ? 'cursor-pointer hover:border-[var(--brand)]' : ''}`}
    >
      <div className="flex items-center justify-between gap-2 text-xs font-medium text-[var(--mut)]">
        <span className="inline-flex items-center gap-1.5">
          {icon && <span style={{ color: accentColor }}>{icon}</span>}
          <span>{label}</span>
          {tooltip && <MetricTooltip text={tooltip} />}
        </span>
        {typeof delta === 'number' && delta !== 0 && (
          <span
            className="text-[11px] font-semibold tabular-nums"
            style={{ color: delta > 0 ? 'var(--ok)' : 'var(--bad)' }}
          >
            {delta > 0 ? `+${delta}%` : `${delta}%`}
          </span>
        )}
      </div>
      <div className="mt-1.5 text-2xl font-bold tracking-tight tabular-nums text-[var(--tx)]">{value}</div>
      {sublabel && <div className="mt-1 text-xs text-[var(--mut)]">{sublabel}</div>}
    </div>
  );
}
