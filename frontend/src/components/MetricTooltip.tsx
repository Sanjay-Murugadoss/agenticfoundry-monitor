import React, { useState } from 'react';
import { HelpCircle } from 'lucide-react';

export function MetricTooltip({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="relative inline-flex items-center ml-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        className="text-[var(--mut)] hover:text-[var(--brand)] focus-visible:outline-none"
        aria-label="Metric explanation"
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>
      {open && (
        <span className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 w-56 p-2.5 rounded-lg bg-[var(--card2)] border border-[var(--bd)] text-[11px] text-[var(--tx)] shadow-xl z-50 pointer-events-none">
          {text}
        </span>
      )}
    </span>
  );
}
