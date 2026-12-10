import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, RotateCcw, ShieldAlert } from 'lucide-react';
import { api } from '../lib/api';

export function FalloutReviewPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const { data, isLoading } = useQuery({
    queryKey: ['review-queue'],
    queryFn: async () => (await api.get('/executions', { params: { status: 'needs_review', pageSize: 50 } })).data,
  });

  const items = data?.items || [];

  const handleApprove = async (id: string) => {
    setBusyId(id);
    try {
      await api.patch(`/executions/${id}/review`, {
        status: 'approved',
        reviewerNotes: notes[id] || 'Approved by operator',
      });
      await qc.invalidateQueries();
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectAndRerun = async (id: string) => {
    setBusyId(id);
    try {
      await api.patch(`/executions/${id}/review`, {
        status: 'rejected',
        reviewerNotes: notes[id] || 'Rejected and re-run',
      });
      await api.post(`/executions/${id}/retry`);
      await qc.invalidateQueries();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <section className="af-card p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-[var(--warn)]" />
            <span>Fallout & Human Review Queue</span>
          </h1>
          <p className="text-xs text-[var(--mut)] mt-0.5">
            Executions flagged with low OCR confidence (&lt;82%), anomalies, or errors awaiting engineer sign-off.
          </p>
        </div>
        <span className="cosmos-input text-xs font-semibold">
          {items.length} awaiting review
        </span>
      </section>

      <div className="af-card p-4">
        {isLoading ? (
          <div className="text-xs text-[var(--mut)] py-8 text-center">Loading review queue…</div>
        ) : items.length === 0 ? (
          <div className="text-xs text-[var(--ok)] py-10 text-center font-semibold">
            ✔ All caught up! No executions currently require human review.
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((ex: any) => (
              <div
                key={ex.id}
                className="p-4 rounded-xl bg-[var(--card2)] border border-[var(--bd)] flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="space-y-1 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => navigate(`/executions/${ex.id}`)}
                      className="font-mono text-xs font-bold text-[var(--brand)] hover:underline"
                    >
                      #{ex.id}
                    </button>
                    <span className="text-xs font-semibold">{ex.workflow_name}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--bad)]/15 text-[var(--bad)]">
                      {ex.status}
                    </span>
                    {ex.is_anomaly && (
                      <span className="text-[11px] text-[var(--warn)]">{ex.anomaly_reason}</span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--mut)] font-mono">
                    {ex.started_at ? new Date(ex.started_at).toLocaleString() : '—'} · {(ex.duration_ms / 1000).toFixed(2)}s · {ex.total_tokens} tokens
                  </div>
                  <input
                    value={notes[ex.id] || ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [ex.id]: e.target.value }))}
                    placeholder="Add optional reviewer note or correction…"
                    className="cosmos-input text-xs w-full max-w-md mt-1.5"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    disabled={busyId === ex.id}
                    onClick={() => handleApprove(ex.id)}
                    className="cosmos-input text-xs font-semibold text-[var(--ok)] flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve & Publish
                  </button>
                  <button
                    disabled={busyId === ex.id}
                    onClick={() => handleRejectAndRerun(ex.id)}
                    className="af-btn-pri px-3 py-1.5 text-xs flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reject & Re-run
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
