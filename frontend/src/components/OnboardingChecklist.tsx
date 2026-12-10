import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Circle, X } from 'lucide-react';

export function OnboardingChecklist({
  hasExecutions,
  hasParts,
}: {
  hasExecutions: boolean;
  hasParts: boolean;
}) {
  const [dismissed, setDismissed] = useState(
    () => localStorage.getItem('af_onboarding_dismissed') === '1'
  );

  if (dismissed || (hasExecutions && hasParts)) return null;

  const dismiss = () => {
    localStorage.setItem('af_onboarding_dismissed', '1');
    setDismissed(true);
  };

  const steps = [
    { label: 'Select your role or vessel filter in the header', done: true, to: '/fleet' },
    { label: 'Upload a ship manual or run the 1-Click Live OCR Demo', done: hasExecutions, to: '/run' },
    { label: 'Inspect extracted spare parts & maintenance tickets', done: hasParts, to: '/maintenance' },
  ];

  return (
    <section className="af-card p-4 border-[var(--brand)]/40 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-bold text-[var(--tx)]">Quick Start Checklist</div>
        <button
          type="button"
          onClick={dismiss}
          className="p-1 text-[var(--mut)] hover:text-[var(--tx)] cursor-pointer"
          aria-label="Dismiss checklist"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {steps.map((s) => (
          <Link
            key={s.label}
            to={s.to}
            className="flex items-center gap-2 rounded-lg border border-[var(--bd)] bg-[var(--card2)] p-2.5 text-xs no-underline text-[var(--tx)] hover:border-[var(--brand)]"
          >
            {s.done ? (
              <CheckCircle2 className="w-4 h-4 text-[var(--ok)] shrink-0" />
            ) : (
              <Circle className="w-4 h-4 text-[var(--mut)] shrink-0" />
            )}
            <span>{s.label}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}
