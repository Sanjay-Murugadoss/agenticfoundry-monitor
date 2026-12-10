import React from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';

export function FriendlyErrorBanner({ error, onRetry }: { error: string; onRetry?: () => void }) {
  if (!error) return null;

  let guidance = error;
  let action: React.ReactNode = null;

  if (error.includes('401') || error.includes('403')) {
    guidance = 'n8n rejected the API key or Webhook Secret. Verify your credentials in Settings.';
    action = (
      <Link to="/settings" className="text-[var(--brand)] font-semibold no-underline">
        Open Settings →
      </Link>
    );
  } else if (error.includes('404')) {
    guidance = "The webhook path wasn't found. Make sure your workflow is toggled Active (Published) in n8n Cloud.";
  } else if (error.toLowerCase().includes('timeout') || error.toLowerCase().includes('network')) {
    guidance = 'The backend may be waking up from Render sleep (takes ~30s).';
    if (onRetry) {
      action = (
        <button onClick={onRetry} className="text-[var(--brand)] font-semibold cursor-pointer">
          Retry Now
        </button>
      );
    }
  }

  return (
    <div className="af-card p-3.5 bg-[var(--bad)]/10 border border-[var(--bad)]/30 flex items-center justify-between gap-3 text-xs">
      <div className="flex items-center gap-2 text-[var(--bad)]">
        <AlertTriangle className="w-4 h-4 shrink-0" />
        <span>{guidance}</span>
      </div>
      {action}
    </div>
  );
}
