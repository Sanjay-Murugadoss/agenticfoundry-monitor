import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';

function useCountUp(target: number, duration = 900) {
  const [val, setVal] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setVal(target * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return val;
}

function formatTokens(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return `${Math.round(n)}`;
}

function Sparkline({ data, id }: { data: number[]; id: string }) {
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const pts = data.map((v, i) => {
    const x = (i / Math.max(1, data.length - 1)) * 100;
    const y = 26 - ((v - min) / Math.max(1, max - min)) * 22;
    return `${x},${y}`;
  });
  return (
    <svg viewBox="0 0 100 30" className="w-full h-7 mt-2 overflow-visible">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="var(--brand)" />
          <stop offset="50%" stopColor="var(--brand2)" />
          <stop offset="100%" stopColor="var(--brand3)" />
        </linearGradient>
      </defs>
      <polyline fill="none" stroke={`url(#${id})`} strokeWidth="2.2" strokeLinecap="round" points={pts.join(' ')} />
    </svg>
  );
}

export function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [workflowId, setWorkflowId] = useState<string>('');
  const [range, setRange] = useState<string>('7d');
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);

  const { data: health } = useQuery({
    queryKey: ['health'],
    queryFn: async () => (await api.get('/health')).data,
    refetchInterval: autoRefresh ? 30000 : false,
  });

  const { data: workflows = [] } = useQuery({
    queryKey: ['workflows'],
    queryFn: async () => (await api.get('/workflows')).data,
  });

  const { data: metrics } = useQuery({
    queryKey: ['metrics', workflowId, range],
    queryFn: async () =>
      (await api.get('/dashboard/metrics', { params: { workflowId: workflowId || undefined, range } })).data,
    refetchInterval: autoRefresh ? 30000 : false,
  });

  const kpis = metrics?.kpis || {
    executions: { value: 0, delta: 0 },
    avgDurationSec: { value: 0, delta: 0 },
    tokensUsed: { value: 0, delta: 0 },
    estCostUsd: { value: 0, delta: 0, model: 'gpt-4o-mini' },
  };
  const split = metrics?.statusSplit || { ok: 0, failed: 0, successRate: 0 };

  const cExec = useCountUp(kpis.executions.value);
  const cDur = useCountUp(kpis.avgDurationSec.value);
  const cTok = useCountUp(kpis.tokensUsed.value);
  const cCost = useCountUp(kpis.estCostUsd.value);

  const n8nOnline = Boolean(health?.n8n?.connected || health?.n8n?.reachable);
  const isWebhookMode = (health?.mode || health?.n8n?.mode) === 'webhook_only';
  const syncedAgo = health?.lastSyncAt
    ? `${Math.max(0, Math.round((Date.now() - new Date(health.lastSyncAt).getTime()) / 1000))}s AGO`
    : 'READY';

  const execSpark = (metrics?.executionsPerDay || []).map((d: any) => d.ok + d.failed);
  const tokSpark = (metrics?.tokensPerDay || []).map((d: any) => d.tokens);
  const durSpark = (metrics?.durationTrend || []).map((d: any) => d.avg);

  const peakDay = (metrics?.tokensPerDay || []).reduce(
    (best: any, cur: any) => (cur.tokens > (best?.tokens || -1) ? cur : best),
    null
  );

  const radius = 42;
  const circ = 2 * Math.PI * radius;
  const dashOffset = circ - (split.successRate / 100) * circ;

  return (
    <div className="space-y-4">
      {/* Hero Bento Card */}
      <section className="cosmos-card fade-up p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold px-2.5 py-1 rounded-full border border-[var(--bd)] mb-2">
            <span
              className="live-dot"
              style={{ backgroundColor: n8nOnline ? 'var(--ok)' : 'var(--bad)' }}
            />
            <span>
              {n8nOnline
                ? isWebhookMode
                  ? 'LIVE · WEBHOOK TELEMETRY'
                  : `LIVE · SYNCED ${syncedAgo}`
                : 'N8N OFFLINE'}
            </span>
          </div>
          <p className="text-xs text-[var(--mut)]">Welcome back, {user?.name}.</p>
          <h1 className="text-2xl font-bold mt-0.5">
            <span className="gt">Your workflow, at a glance.</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={workflowId}
            onChange={(e) => setWorkflowId(e.target.value)}
            className="cosmos-input text-xs"
            aria-label="Workflow filter"
          >
            <option value="">All workflows</option>
            {workflows.map((w: any) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>

          <select
            value={range}
            onChange={(e) => setRange(e.target.value)}
            className="cosmos-input text-xs"
            aria-label="Date range"
          >
            <option value="24h">24h</option>
            <option value="7d">7d</option>
            <option value="30d">30d</option>
            <option value="90d">90d</option>
          </select>

          <button
            onClick={() => setAutoRefresh((v) => !v)}
            className={`cosmos-input text-xs font-semibold cursor-pointer ${
              autoRefresh ? 'border-[var(--brand)] text-[var(--brand)]' : ''
            }`}
          >
            ⟳ Auto-refresh 30s
          </button>

          <button onClick={() => navigate('/run')} className="pri px-4 py-2 text-xs">
            ▶ Run workflow
          </button>
        </div>
      </section>

      {/* 4-Column Bento Grid */}
      <section className="bento-grid">
        <div className="cosmos-card cosmos-card-hover fade-up p-4">
          <div className="text-xs text-[var(--mut)] font-semibold">Executions</div>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold">{Math.round(cExec)}</span>
            <span className={`text-xs font-semibold ${kpis.executions.delta >= 0 ? 'text-[var(--ok)]' : 'text-[var(--bad)]'}`}>
              {kpis.executions.delta >= 0 ? '+' : ''}{kpis.executions.delta}%
            </span>
          </div>
          <Sparkline data={execSpark.length ? execSpark : [0, 0]} id="sp1" />
        </div>

        <div className="cosmos-card cosmos-card-hover fade-up p-4">
          <div className="text-xs text-[var(--mut)] font-semibold">Avg duration</div>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold">{cDur.toFixed(2)}s</span>
            <span className={`text-xs font-semibold ${kpis.avgDurationSec.delta <= 0 ? 'text-[var(--ok)]' : 'text-[var(--warn)]'}`}>
              {kpis.avgDurationSec.delta >= 0 ? '+' : ''}{kpis.avgDurationSec.delta}%
            </span>
          </div>
          <Sparkline data={durSpark.length ? durSpark : [0, 0]} id="sp2" />
        </div>

        <div className="cosmos-card cosmos-card-hover fade-up p-4">
          <div className="text-xs text-[var(--mut)] font-semibold">Tokens used</div>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold">{formatTokens(cTok)}</span>
            <span className="text-xs font-semibold text-[var(--brand)]">
              {kpis.tokensUsed.delta >= 0 ? '+' : ''}{kpis.tokensUsed.delta}%
            </span>
          </div>
          <Sparkline data={tokSpark.length ? tokSpark : [0, 0]} id="sp3" />
        </div>

        <div className="cosmos-card cosmos-card-hover fade-up p-4">
          <div className="text-xs text-[var(--mut)] font-semibold">Est. cost</div>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold">${cCost.toFixed(2)}</span>
            <span className="text-[11px] text-[var(--mut)]">{kpis.estCostUsd.model}</span>
          </div>
          <Sparkline data={tokSpark.length ? tokSpark : [0, 0]} id="sp4" />
        </div>

        {/* Executions per day (span 2) */}
        <div className="cosmos-card fade-up p-4 span-2">
          <h3 className="text-xs font-semibold text-[var(--mut)] mb-3">Executions per day</h3>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics?.executionsPerDay || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--bd)" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: 'var(--mut)' }} />
                <YAxis tick={{ fontSize: 10, fill: 'var(--mut)' }} allowDecimals={false} />
                <Tooltip contentStyle={{ background: 'var(--card)', border: '1px solid var(--bd)', borderRadius: 8 }} />
                <Bar dataKey="ok" stackId="a" fill="var(--brand)" radius={[4, 4, 0, 0]} name="OK" />
                <Bar dataKey="failed" stackId="a" fill="var(--bad)" radius={[4, 4, 0, 0]} name="Failed" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Success rate (span 1) */}
        <div className="cosmos-card fade-up p-4 flex flex-col items-center justify-center">
          <h3 className="text-xs font-semibold text-[var(--mut)] mb-2 self-start">Success rate</h3>
          <svg width="110" height="110" viewBox="0 0 110 110">
            <defs>
              <linearGradient id="donutGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="var(--brand)" />
                <stop offset="100%" stopColor="var(--ok)" />
              </linearGradient>
            </defs>
            <circle cx="55" cy="55" r={radius} fill="none" stroke="var(--bd)" strokeWidth="10" />
            <circle
              cx="55"
              cy="55"
              r={radius}
              fill="none"
              stroke="url(#donutGrad)"
              strokeWidth="10"
              strokeDasharray={circ}
              strokeDashoffset={dashOffset}
              strokeLinecap="round"
              transform="rotate(-90 55 55)"
            />
            <text x="55" y="60" textAnchor="middle" fill="var(--tx)" fontSize="18" fontWeight="700">
              {split.successRate}%
            </text>
          </svg>
          <span className="text-xs font-semibold text-[var(--bad)] mt-1">{split.failed} failed</span>
        </div>

        {/* Tokens per day (span 1) */}
        <div className="cosmos-card fade-up p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-semibold text-[var(--mut)]">Tokens per day</h3>
            <span className="text-[11px] text-[var(--mut)]">
              Peak: {peakDay ? peakDay.date.slice(5) : '—'}
            </span>
          </div>
          <div className="h-36">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={metrics?.tokensPerDay || []}>
                <defs>
                  <linearGradient id="tokArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--brand2)" stopOpacity={0.5} />
                    <stop offset="100%" stopColor="var(--brand2)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <Tooltip contentStyle={{ background: 'var(--card)', border: '1px solid var(--bd)', borderRadius: 8 }} />
                <Area type="monotone" dataKey="tokens" stroke="var(--brand2)" fill="url(#tokArea)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Duration trend (span 4) */}
        <div className="cosmos-card fade-up p-4 span-4">
          <h3 className="text-xs font-semibold text-[var(--mut)] mb-3">Duration trend (avg / p95 in seconds)</h3>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={metrics?.durationTrend || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--bd)" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: 'var(--mut)' }} />
                <YAxis tick={{ fontSize: 10, fill: 'var(--mut)' }} />
                <Tooltip contentStyle={{ background: 'var(--card)', border: '1px solid var(--bd)', borderRadius: 8 }} />
                <Line type="monotone" dataKey="avg" stroke="var(--brand)" strokeWidth={2} dot={false} name="Avg (s)" />
                <Line type="monotone" dataKey="p95" stroke="var(--brand3)" strokeWidth={2} dot={false} name="P95 (s)" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Recent executions (span 4) */}
        <div className="cosmos-card fade-up p-4 span-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold text-[var(--mut)]">Recent executions</h3>
            <Link to="/executions" className="text-xs font-semibold text-[var(--brand)] no-underline">
              View all ›
            </Link>
          </div>

          {(!metrics?.recentExecutions || metrics.recentExecutions.length === 0) ? (
            <div className="text-center py-8 text-xs text-[var(--mut)]">
              No executions recorded yet. Click <strong>Run workflow</strong> or <strong>Sync</strong> to get started.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-[var(--mut)] border-b border-[var(--bd)]">
                    <th className="py-2 pr-3">ID</th>
                    <th className="py-2 pr-3">Date & time</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Duration</th>
                    <th className="py-2 pr-3">Tokens</th>
                    {user?.role === 'admin' && <th className="py-2 pr-3">Run by</th>}
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.recentExecutions.map((ex: any) => (
                    <tr
                      key={ex.id}
                      onClick={() => navigate(`/executions/${ex.id}`)}
                      className="border-b border-[var(--bd)]/50 hover:bg-[var(--brand)]/5 cursor-pointer"
                    >
                      <td className="py-2.5 pr-3 font-mono">#{ex.id}</td>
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
                      </td>
                      <td className="py-2.5 pr-3">{(ex.duration_ms / 1000).toFixed(2)}s</td>
                      <td className="py-2.5 pr-3">{ex.total_tokens}</td>
                      {user?.role === 'admin' && (
                        <td className="py-2.5 pr-3 text-[var(--mut)]">{ex.run_by_name || 'n8n'}</td>
                      )}
                      <td className="py-2.5 text-right text-[var(--brand)] font-semibold">View ›</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
