import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';

export function ExecutionComparePage() {
  const [params, setParams] = useSearchParams();
  const [a, setA] = useState(params.get('a') || '');
  const [b, setB] = useState(params.get('b') || '');

  const { data: list } = useQuery({
    queryKey: ['executions-compare-list'],
    queryFn: async () => (await api.get('/executions', { params: { pageSize: 50 } })).data,
  });

  const { data: diff, isLoading } = useQuery({
    queryKey: ['compare', a, b],
    queryFn: async () => (await api.get('/executions/compare', { params: { a, b } })).data,
    enabled: Boolean(a && b),
  });

  const items = list?.items || [];

  return (
    <div className="space-y-4">
      <div className="af-card p-4 flex flex-wrap items-center gap-3">
        <select
          value={a}
          onChange={(e) => {
            setA(e.target.value);
            setParams({ a: e.target.value, b });
          }}
          className="cosmos-input text-xs"
        >
          <option value="">Select Execution A</option>
          {items.map((x: any) => (
            <option key={x.id} value={x.id}>
              #{x.id} · {x.workflow_name} ({x.status})
            </option>
          ))}
        </select>

        <span className="text-xs text-[var(--mut)] font-bold">VS</span>

        <select
          value={b}
          onChange={(e) => {
            setB(e.target.value);
            setParams({ a, b: e.target.value });
          }}
          className="cosmos-input text-xs"
        >
          <option value="">Select Execution B</option>
          {items.map((x: any) => (
            <option key={x.id} value={x.id}>
              #{x.id} · {x.workflow_name} ({x.status})
            </option>
          ))}
        </select>
      </div>

      {isLoading && <div className="text-xs text-[var(--mut)] text-center py-8">Comparing executions…</div>}

      {diff && (
        <>
          <div className="af-bento">
            <div className="af-card p-4">
              <div className="text-xs text-[var(--mut)]">Duration Δ</div>
              <div className="text-xl font-bold font-mono mt-1">
                {diff.deltas.duration_ms >= 0 ? '+' : ''}
                {(diff.deltas.duration_ms / 1000).toFixed(2)}s
              </div>
            </div>
            <div className="af-card p-4">
              <div className="text-xs text-[var(--mut)]">Tokens Δ</div>
              <div className="text-xl font-bold font-mono mt-1">
                {diff.deltas.total_tokens >= 0 ? '+' : ''}
                {diff.deltas.total_tokens}
              </div>
            </div>
            <div className="af-card p-4">
              <div className="text-xs text-[var(--mut)]">Cost Δ</div>
              <div className="text-xl font-bold font-mono mt-1">
                {diff.deltas.estimated_cost_usd >= 0 ? '+' : ''}${diff.deltas.estimated_cost_usd}
              </div>
            </div>
            <div className="af-card p-4">
              <div className="text-xs text-[var(--mut)]">Status</div>
              <div className="text-sm font-bold mt-1">
                {diff.a.status} → {diff.b.status}
              </div>
            </div>
          </div>

          <div className="af-card p-4 overflow-x-auto">
            <h3 className="text-xs font-semibold text-[var(--mut)] mb-3">Node Timing Comparison</h3>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-[var(--mut)] border-b border-[var(--bd)]">
                  <th className="py-2 pr-3">Node</th>
                  <th className="py-2 pr-3">Run A</th>
                  <th className="py-2 pr-3">Run B</th>
                  <th className="py-2">Delta</th>
                </tr>
              </thead>
              <tbody>
                {diff.nodeDiffs.map((n: any) => (
                  <tr key={n.nodeName} className="border-b border-[var(--bd)]/50">
                    <td className="py-2 pr-3 font-semibold">{n.nodeName}</td>
                    <td className="py-2 pr-3 font-mono">{(n.aMs / 1000).toFixed(2)}s</td>
                    <td className="py-2 pr-3 font-mono">{(n.bMs / 1000).toFixed(2)}s</td>
                    <td className={`py-2 font-mono ${n.deltaMs > 0 ? 'text-[var(--bad)]' : 'text-[var(--ok)]'}`}>
                      {n.deltaMs >= 0 ? '+' : ''}
                      {(n.deltaMs / 1000).toFixed(2)}s
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
