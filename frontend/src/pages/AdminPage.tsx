import React from 'react';
import { Link } from 'react-router-dom';
import { Activity, KeyRound, Plug, Settings, Users } from 'lucide-react';

const ADMIN_CARDS = [
  {
    to: '/users',
    title: 'Users & Engineers',
    desc: 'Add engineers, manage roles, reset passwords, and disable inactive accounts.',
    icon: Users,
  },
  {
    to: '/access',
    title: 'Workflow & Vessel Access',
    desc: 'Control which engineers can view and trigger specific vessel workflows.',
    icon: KeyRound,
  },
  {
    to: '/activity',
    title: '7-Day Activity Audit Log',
    desc: 'Inspect system events, runs, workload rebalancing, and configuration changes.',
    icon: Activity,
  },
  {
    to: '/settings',
    title: 'Settings, OCR & Integrations',
    desc: 'Configure OCR providers, n8n hookup, two-tier LLM pricing, and export diagnostics.',
    icon: Plug,
  },
];

export function AdminPage() {
  return (
    <div className="space-y-4">
      <div className="af-card p-5">
        <h1 className="text-xl font-bold text-[var(--tx)] flex items-center gap-2">
          <Settings className="w-5 h-5 text-[var(--brand)]" />
          <span>Administration Hub</span>
        </h1>
        <p className="text-xs text-[var(--mut)] mt-1">
          Central control center for fleet permissions, OCR providers, integrations, and diagnostics.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {ADMIN_CARDS.map((c) => {
          const Icon = c.icon;
          return (
            <Link key={c.to} to={c.to} className="af-card af-card-hover p-5 no-underline space-y-2">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--tx)]">
                <Icon className="w-4 h-4 text-[var(--brand)]" />
                <span>{c.title}</span>
              </div>
              <p className="text-xs text-[var(--mut)]">{c.desc}</p>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
