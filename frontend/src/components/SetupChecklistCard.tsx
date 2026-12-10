import React from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Circle } from 'lucide-react';

interface Props {
  hasApiKey: boolean;
  isWebhookMode?: boolean;
  n8nOnline?: boolean;
  hasExecutions: boolean;
  onSyncNow: () => void;
  onDismiss: () => void;
}

export function SetupChecklistCard({ hasApiKey, isWebhookMode, n8nOnline, hasExecutions, onSyncNow, onDismiss }: Props) {
  const connected = hasApiKey || (isWebhookMode && n8nOnline);
  if (connected && hasExecutions) return null;

  return (
    <section className="af-card p-5 space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold">Welcome to AgenticFoundry Monitor</h2>
          <p className="text-xs text-[var(--mut)]">Complete these quick steps to start monitoring your n8n workflows.</p>
        </div>
        <button onClick={onDismiss} className="text-xs text-[var(--mut)] hover:text-[var(--tx)]">
          Dismiss
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="p-3 rounded-lg bg-[var(--bg)] border border-[var(--bd)] flex items-start gap-2.5">
          {connected ? <CheckCircle2 className="w-4 h-4 text-[var(--ok)] shrink-0 mt-0.5" /> : <Circle className="w-4 h-4 text-[var(--mut)] shrink-0 mt-0.5" />}
          <div className="text-xs">
            <div className="font-semibold">1. Connect n8n Cloud</div>
            <Link to="/settings" className="text-[var(--brand)] font-semibold no-underline">
              {connected ? (isWebhookMode ? 'Webhook Mode Active ✔' : 'Configured ✔') : 'Configure in Settings →'}
            </Link>
          </div>
        </div>

        <div className="p-3 rounded-lg bg-[var(--bg)] border border-[var(--bd)] flex items-start gap-2.5">
          {hasExecutions ? <CheckCircle2 className="w-4 h-4 text-[var(--ok)] shrink-0 mt-0.5" /> : <Circle className="w-4 h-4 text-[var(--mut)] shrink-0 mt-0.5" />}
          <div className="text-xs">
            <div className="font-semibold">2. Sync Workflows & Runs</div>
            <button onClick={onSyncNow} className="text-[var(--brand)] font-semibold cursor-pointer">
              Sync Now →
            </button>
          </div>
        </div>

        <div className="p-3 rounded-lg bg-[var(--bg)] border border-[var(--bd)] flex items-start gap-2.5">
          <Circle className="w-4 h-4 text-[var(--mut)] shrink-0 mt-0.5" />
          <div className="text-xs">
            <div className="font-semibold">3. Trigger a Test Run</div>
            <Link to="/run" className="text-[var(--brand)] font-semibold no-underline">
              Open Run Studio →
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
