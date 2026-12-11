import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Check, Copy, Download, ExternalLink, Flag, RotateCcw } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';

export function ExecutionDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [tab, setTab] = useState<'formatted' | 'ocr' | 'json'>('formatted');
  const [selectedNode, setSelectedNode] = useState<any | null>(null);
  const [retryMsg, setRetryMsg] = useState('');
  const [copied, setCopied] = useState(false);

  const { data: ex, isLoading } = useQuery({
    queryKey: ['execution', id],
    queryFn: async () => (await api.get(`/executions/${id}`)).data,
  });

  if (isLoading) return <div className="text-xs text-[var(--mut)] py-10 text-center">Loading execution…</div>;
  if (!ex) return <div className="text-xs text-[var(--bad)] py-10 text-center">Execution not found.</div>;

  const nodes: any[] = ex.node_timeline || [];
  const maxMs = Math.max(...nodes.map((n) => (n.startOffsetMs || 0) + (n.executionTimeMs || 0)), 1);

  const handleRetry = async () => {
    setRetryMsg('');
    try {
      await api.post(`/executions/${ex.id}/retry`);
      setRetryMsg('Retry triggered successfully.');
    } catch (err: any) {
      setRetryMsg(err?.response?.data?.detail || 'Retry failed.');
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(JSON.stringify(ex.output ?? {}, null, 2));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleReview = async (status: 'approved' | 'pending') => {
    await api.patch(`/executions/${ex.id}/review`, { status });
    await qc.invalidateQueries();
  };

  const handleDownload = () => {
    const blob = new Blob([JSON.stringify(ex.output ?? {}, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `execution-${ex.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate(-1)} className="cosmos-input text-xs cursor-pointer">
            ‹ Back
          </button>
          <h1 className="text-lg font-bold font-mono">Execution #{ex.id}</h1>
          <span
            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
              ex.status === 'success' ? 'bg-[var(--ok)]/15 text-[var(--ok)]' : 'bg-[var(--bad)]/15 text-[var(--bad)]'
            }`}
          >
            {ex.status}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => handleReview('approved')} className="cosmos-input text-xs font-semibold text-[var(--ok)] flex items-center gap-1 cursor-pointer">
            <Check className="w-3.5 h-3.5" /> Approve
          </button>
          <button onClick={() => handleReview('pending')} className="cosmos-input text-xs font-semibold text-[var(--warn)] flex items-center gap-1 cursor-pointer">
            <Flag className="w-3.5 h-3.5" /> Flag for Review
          </button>
          <button onClick={handleRetry} className="cosmos-input text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
            <RotateCcw className="w-3.5 h-3.5" /> Re-run
          </button>
          <a
            href={ex.openInN8nUrl || ex.n8n_url}
            target="_blank"
            rel="noreferrer"
            className="af-btn-pri px-3 py-1.5 text-xs flex items-center gap-1.5 no-underline"
          >
            Open in n8n <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {retryMsg && <div className="af-card p-3 text-xs text-[var(--brand)]">{retryMsg}</div>}
      {ex.error_message && (
        <div className="af-card p-3 text-xs text-[var(--bad)] bg-[var(--bad)]/10 border border-[var(--bad)]/30">
          <strong>Error:</strong> {ex.error_message}
        </div>
      )}

      <div className="af-bento">
        <div className="af-card p-4">
          <div className="text-xs text-[var(--mut)]">Total Tokens</div>
          <div className="text-xl font-bold font-mono mt-1">
            {ex.total_tokens ? ex.total_tokens : <span className="text-sm text-[var(--mut)]">Usage unavailable</span>}
          </div>
        </div>
        <div className="af-card p-4">
          <div className="text-xs text-[var(--mut)]">Prompt / Completion</div>
          <div className="text-xl font-bold font-mono mt-1">
            {ex.total_tokens ? `${ex.prompt_tokens} / ${ex.completion_tokens}` : <span className="text-sm text-[var(--mut)]">Usage unavailable</span>}
          </div>
        </div>
        <div className="af-card p-4">
          <div className="text-xs text-[var(--mut)]">Est. Cost</div>
          <div className="text-xl font-bold font-mono mt-1">
            {ex.total_tokens ? `$${Number(ex.estimated_cost_usd || 0).toFixed(4)}` : <span className="text-sm text-[var(--mut)]">Usage unavailable</span>}
          </div>
        </div>
        <div className="af-card p-4">
          <div className="text-xs text-[var(--mut)]">Duration</div>
          <div className="text-xl font-bold font-mono mt-1">{(ex.duration_ms / 1000).toFixed(2)}s</div>
        </div>
      </div>

      {/* Node Waterfall Timeline */}
      <div className="af-card p-4 space-y-3">
        <h3 className="text-xs font-semibold text-[var(--mut)]">Node Waterfall Timeline (click node to inspect)</h3>
        {nodes.length === 0 ? (
          <div className="text-xs text-[var(--mut)]">No node timeline data available.</div>
        ) : (
          <div className="space-y-2">
            {nodes.map((n, idx) => {
              const leftPct = ((n.startOffsetMs || 0) / maxMs) * 100;
              const widthPct = Math.max(2, ((n.executionTimeMs || 0) / maxMs) * 100);
              return (
                <div
                  key={`${n.nodeName}-${idx}`}
                  onClick={() => setSelectedNode(n)}
                  className="p-2 rounded-lg hover:bg-[var(--brand)]/5 cursor-pointer border border-transparent hover:border-[var(--bd)]"
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-semibold">{n.nodeName}</span>
                    <span className="font-mono text-[11px] text-[var(--mut)]">
                      {(n.executionTimeMs / 1000).toFixed(2)}s · {n.totalTokens} tok
                    </span>
                  </div>
                  <div className="w-full bg-[var(--bd)]/50 rounded-full h-2.5 relative overflow-hidden">
                    <div className="tl absolute top-0" style={{ left: `${leftPct}%`, width: `${widthPct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {selectedNode && (
          <div className="mt-3 p-3 rounded-lg bg-[var(--bg)] border border-[var(--bd)] text-xs space-y-1">
            <div className="font-bold">Node Inspector: {selectedNode.nodeName}</div>
            {selectedNode.error && <div className="text-[var(--bad)]">Error: {selectedNode.error}</div>}
            <pre className="font-mono text-[11px] overflow-x-auto whitespace-pre-wrap text-[var(--mut)]">
              {selectedNode.outputPreview || 'No output preview'}
            </pre>
          </div>
        )}
      </div>

      {/* Final Output */}
      <div className="af-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex gap-2">
            <button
              onClick={() => setTab('formatted')}
              className={`cosmos-input text-xs font-semibold cursor-pointer ${tab === 'formatted' ? 'border-[var(--brand)] text-[var(--brand)]' : ''}`}
            >
              Formatted Parts & Jobs
            </button>
            <button
              onClick={() => setTab('ocr')}
              className={`cosmos-input text-xs font-semibold cursor-pointer ${tab === 'ocr' ? 'border-[var(--brand)] text-[var(--brand)]' : ''}`}
            >
              PP-OCR Text
            </button>
            <button
              onClick={() => setTab('json')}
              className={`cosmos-input text-xs font-semibold cursor-pointer ${tab === 'json' ? 'border-[var(--brand)] text-[var(--brand)]' : ''}`}
            >
              Raw JSON
            </button>
          </div>
          <div className="flex gap-2">
            <button onClick={handleCopy} className="cosmos-input text-xs flex items-center gap-1 cursor-pointer">
              <Copy className="w-3.5 h-3.5" /> {copied ? '✔ Copied' : 'Copy'}
            </button>
            <button onClick={handleDownload} className="cosmos-input text-xs flex items-center gap-1 cursor-pointer">
              <Download className="w-3.5 h-3.5" /> Download
            </button>
          </div>
        </div>

        {tab === 'ocr' ? (
          <pre className="font-mono text-xs bg-[var(--bg)] p-3 rounded-lg overflow-x-auto whitespace-pre-wrap">
            {ex.output?.ocrTextPreview || 'No PP-OCR text preview recorded for this run.'}
          </pre>
        ) : tab === 'json' || !ex.output || typeof ex.output !== 'object' ? (
          <pre className="font-mono text-xs bg-[var(--bg)] p-3 rounded-lg overflow-x-auto">
            {JSON.stringify(ex.output ?? {}, null, 2)}
          </pre>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {Object.entries(ex.output).map(([k, v]) => (
              <div key={k} className="p-2.5 rounded-lg bg-[var(--bg)] border border-[var(--bd)]">
                <div className="text-[11px] text-[var(--mut)] font-semibold">{k}</div>
                <div className="text-xs font-mono mt-0.5 break-all">
                  {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
