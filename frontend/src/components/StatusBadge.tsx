import React from 'react';

type BadgeTone = 'ok' | 'bad' | 'warn' | 'info' | 'neutral';

const TONE_MAP: Record<BadgeTone, { bg: string; fg: string; bd: string }> = {
  ok: { bg: 'rgba(52, 211, 153, 0.14)', fg: 'var(--ok)', bd: 'rgba(52, 211, 153, 0.35)' },
  bad: { bg: 'rgba(251, 113, 133, 0.14)', fg: 'var(--bad)', bd: 'rgba(251, 113, 133, 0.35)' },
  warn: { bg: 'rgba(251, 191, 36, 0.14)', fg: 'var(--warn)', bd: 'rgba(251, 191, 36, 0.35)' },
  info: { bg: 'rgba(56, 189, 248, 0.14)', fg: 'var(--brand)', bd: 'rgba(56, 189, 248, 0.35)' },
  neutral: { bg: 'var(--card2)', fg: 'var(--mut)', bd: 'var(--bd)' },
};

function inferTone(status: string): BadgeTone {
  const s = (status || '').toLowerCase();
  if (['success', 'ok', 'active', 'approved', 'verified', 'completed', 'ticket dispatched'].includes(s)) return 'ok';
  if (['error', 'failed', 'rejected', 'critical', 'disabled'].includes(s)) return 'bad';
  if (['pending', 'needs_review', 'standby', 'warning', 'high', 'scheduled'].includes(s)) return 'warn';
  if (['processing', 'running', 'queued', 'in progress'].includes(s)) return 'info';
  return 'neutral';
}

export function StatusBadge({ status, label, tone }: { status: string; label?: string; tone?: BadgeTone }) {
  const t = TONE_MAP[tone || inferTone(status)];
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide"
      style={{ backgroundColor: t.bg, color: t.fg, borderColor: t.bd }}
    >
      {label || status}
    </span>
  );
}
