import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Download, GitCompare } from 'lucide-react';
import { api, API_BASE_URL } from '../lib/api';

export function ExecutionsPage() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [workflowId, setWorkflowId] = useState('');
  const [status, setStatus] = useState('all');
  const [dateRange, setDateRange] = useState('any');
  const [onlyAnomalies, setOnlyAnomalies] = useState(false);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);

  const { data: workflows = [] } = useQuery({
    queryKey: ['workflows'],
    queryFn: async () => (await api.get('/workflows')).data,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['executions', search, workflowId, status, dateRange, onlyAnomalies, page],
    queryFn: async () =>
      (
        await api.get('/executions', {
          params: {
            search: search || undefined,
            workflowId: workflowId || undefined,
            status: status !== 'all' ? status : undefined,
            dateRange: dateRange !== 'any' ? dateRange : undefined,
            onlyAnomalies,
            page,
            pageSize: 20,
          },
        })
      ).data,
  });

  const toggleSelect = (id: string) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 2 ? [prev[1], id] : [...prev, id]
    );
  };

  const handleExportCsv = async () => {
    const token = localStorage.getItem('af_token');
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (workflowId) params.set('workflowId', workflowId);
    if (status !== 'all') params.set('status', status);
    if (dateRange !== 'any') params.set('dateRange', dateRange);
    if (onlyAnomalies) params.set('onlyAnomalies', 'true');

    const res = await fetch(`${API_BASE_URL}/executions/export.csv?${params.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'executions.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="af-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search ID, workflow, error…"
            className="cosmos-input text-xs w-48"
          />
          <select value={workflowId} onChange={(e) => { setWorkflowId(e.target.value); setPage(1); }} className="cosmos-input text-xs">
            <option value="">All workflows</option>
            {workflows.map((w: any) => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="cosmos-input text-xs">
            <option value="all">All statuses</option>
            <option value="success">Success</option>
            <option value="error">Failed</option>
            <option value="running">Running</option>
          </select>
          <select value={dateRange} onChange={(e) => { setDateRange(e.target.value); setPage(1); }} className="cosmos-input text-xs">
            <option value="any">Any date</option>
            <option value="today">Today</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
          </select>
          <label className="flex items-center gap-1.5 text-xs text-[var(--mut)] cursor-pointer px-2">
            <input type="checkbox" checked={onlyAnomalies} onChange={(e) => setOnlyAnomalies(e.target.checked)} />
            Only Anomalies
          </label>
        </div>

        <div className="flex items-center gap-2">
          {selected.length === 2 && (
            <button
              onClick={() => navigate(`/compare?a=${selected[0]}&b=${selected[1]}`)}
              className="af-btn-pri px-3 py-1.5 text-xs flex items-center gap-1.5"
            >
              <GitCompare className="w-3.5 h-3.5" /> Compare selected (2)
            </button>
          )}
          <button onClick={handleExportCsv} className="cosmos-input text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
        </div>
      </div>

      <div className="af-card p-4 overflow-x-auto">
        {isLoading ? (
          <div className="text-xs text-[var(--mut)] py-8 text-center">Loading executions…</div>
        ) : !data?.items?.length ? (
          <div className="text-xs text-[var(--mut)] py-8 text-center">No executions match your filters.</div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-[var(--mut)] border-b border-[var(--bd)]">
                <th className="py-2 pr-2 w-8"></th>
                <th className="py-2 pr-3">ID</th>
                <th className="py-2 pr-3">Workflow</th>
                <th className="py-2 pr-3">Started</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Duration</th>
                <th className="py-2 pr-3">Tokens</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((ex: any) => (
                <tr key={ex.id} className="border-b border-[var(--bd)]/50 hover:bg-[var(--brand)]/5">
                  <td className="py-2.5 pr-2">
                    <input
                      type="checkbox"
                      checked={selected.includes(ex.id)}
                      onChange={() => toggleSelect(ex.id)}
                      aria-label={`Select ${ex.id}`}
                    />
                  </td>
                  <td className="py-2.5 pr-3 font-mono cursor-pointer" onClick={() => navigate(`/executions/${ex.id}`)}>
                    #{ex.id}
                  </td>
                  <td className="py-2.5 pr-3 cursor-pointer" onClick={() => navigate(`/executions/${ex.id}`)}>
                    {ex.workflow_name}
                  </td>
                  <td className="py-2.5 pr-3 text-[var(--mut)]">
                    {ex.started_at ? new Date(ex.started_at).toLocaleString() : '—'}
                  </td>
                  <td className="py-2.5 pr-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        ex.status === 'success'
                          ? 'bg-[var(--ok)]/15 text-[var(--ok)]'
                          : ex.status === 'error'
                          ? 'bg-[var(--bad)]/15 text-[var(--bad)]'
                          : 'bg-[var(--warn)]/15 text-[var(--warn)]'
                      }`}
                    >
                      {ex.status}
                    </span>
                    {ex.is_anomaly && <span className="ml-1.5 text-[var(--warn)]" title={ex.anomaly_reason}>⚠</span>}
                  </td>
                  <td className="py-2.5 pr-3 font-mono">{(ex.duration_ms / 1000).toFixed(2)}s</td>
                  <td className="py-2.5 pr-3 font-mono">{ex.total_tokens}</td>
                  <td className="py-2.5 text-right">
                    <button onClick={() => navigate(`/executions/${ex.id}`)} className="text-[var(--brand)] font-semibold">
                      View ›
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {data && data.totalPages > 1 && (
          <div className="flex items-center justify-between pt-4 text-xs text-[var(--mut)]">
            <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="cosmos-input disabled:opacity-40">
              ‹ Prev
            </button>
            <span>
              Page {data.page} of {data.totalPages} ({data.total} total)
            </span>
            <button
              disabled={page >= data.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="cosmos-input disabled:opacity-40"
            >
              Next ›
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
