import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';

interface Props {
  open: boolean;
  onClose: () => void;
  onToggleTheme: () => void;
}

export function CommandPalette({ open, onClose, onToggleTheme }: Props) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (open) onClose();
      } else if (e.key === 'Escape' && open) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const actions = [
    { label: 'Go to Dashboard', run: () => navigate('/') },
    { label: 'Go to Executions', run: () => navigate('/executions') },
    { label: 'Compare Executions', run: () => navigate('/compare') },
    { label: 'Run Workflow Studio', run: () => navigate('/run') },
    { label: 'Sync n8n now', run: async () => { await api.post('/sync'); await qc.invalidateQueries(); } },
    { label: 'Toggle Dark / Light Theme', run: () => onToggleTheme() },
    { label: 'Settings & Diagnostics', run: () => navigate('/settings') },
  ].filter((a) => a.label.toLowerCase().includes(query.toLowerCase()));

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-center pt-24 p-4" onClick={onClose}>
      <div className="af-card w-full max-w-md p-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b border-[var(--bd)] pb-2.5 mb-3">
          <Search className="w-4 h-4 text-[var(--mut)]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command or page…"
            className="bg-transparent text-sm text-[var(--tx)] outline-none flex-1"
          />
          <button onClick={onClose} className="text-[var(--mut)] hover:text-[var(--tx)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1 max-h-64 overflow-y-auto">
          {actions.map((a) => (
            <button
              key={a.label}
              onClick={() => {
                a.run();
                onClose();
              }}
              className="w-full text-left px-3 py-2 rounded-lg text-xs font-semibold hover:bg-[var(--brand)]/15 hover:text-[var(--brand)] transition-colors"
            >
              {a.label}
            </button>
          ))}
          {actions.length === 0 && <div className="text-xs text-[var(--mut)] py-4 text-center">No matching commands</div>}
        </div>
      </div>
    </div>
  );
}
