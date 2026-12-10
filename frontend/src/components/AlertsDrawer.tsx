import React from 'react';
import { X, Check, CheckCheck } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';

export function AlertsDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: alerts = [] } = useQuery({
    queryKey: ['alerts'],
    queryFn: async () => (await api.get('/alerts')).data,
    enabled: open,
  });

  if (!open) return null;

  const act = async (id: number, action: 'acknowledge' | 'resolve') => {
    await api.patch(`/alerts/${id}`, { action });
    await qc.invalidateQueries({ queryKey: ['alerts'] });
    await qc.invalidateQueries({ queryKey: ['metrics'] });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex justify-end" onClick={onClose}>
      <div className="w-full max-w-md bg-[var(--card)] border-l border-[var(--bd)] h-full p-5 overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold">Anomaly & Budget Alerts</h2>
          <button onClick={onClose} className="text-[var(--mut)] hover:text-[var(--tx)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        {alerts.length === 0 ? (
          <div className="text-xs text-[var(--mut)] py-10 text-center">No alerts recorded. Everything looks healthy.</div>
        ) : (
          <div className="space-y-3">
            {alerts.map((a: any) => (
              <div key={a.id} className="af-card p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                      a.severity === 'critical' ? 'bg-[var(--bad)]/15 text-[var(--bad)]' : 'bg-[var(--warn)]/15 text-[var(--warn)]'
                    }`}
                  >
                    {a.severity} · {a.status}
                  </span>
                  <span className="text-[11px] text-[var(--mut)]">{new Date(a.created_at).toLocaleString()}</span>
                </div>
                <div className="text-xs font-bold">{a.title}</div>
                <div className="text-xs text-[var(--mut)]">{a.message}</div>
                {a.status !== 'resolved' && (
                  <div className="flex gap-2 pt-1">
                    {a.status === 'open' && (
                      <button onClick={() => act(a.id, 'acknowledge')} className="cosmos-input text-[11px] flex items-center gap-1 cursor-pointer">
                        <Check className="w-3 h-3" /> Acknowledge
                      </button>
                    )}
                    <button onClick={() => act(a.id, 'resolve')} className="cosmos-input text-[11px] flex items-center gap-1 cursor-pointer text-[var(--ok)]">
                      <CheckCheck className="w-3 h-3" /> Resolve
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
