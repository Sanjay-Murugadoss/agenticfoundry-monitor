import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Anchor, Zap } from 'lucide-react';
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
import { formatCurrency, formatTokens } from '../lib/format';
import { MetricTooltip } from '../components/MetricTooltip';

function useCountUp(target: number, duration = 800) {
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

function Sparkline({ data, id }: { data: number[]; id: string }) {
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const pts = data.map((v, i) => {
    const x = (i / Math.max(1, data.length - 1)) * 100;
    const y = 26 - ((v - min) / Math.max(1, max - min)) * 22;
    return `${x},${y}`;
  });
  return (
    <svg viewBox="0 0 100 30" className="w-full h-6 mt-2 overflow-visible">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="var(--brand)" />
          <stop offset="50%" stopColor="var(--teal)" />
          <stop offset="100%" stopColor="var(--indigo)" />
        </linearGradient>
      </defs>
      <polyline fill="none" stroke={`url(#${id})`} strokeWidth="2.2" strokeLinecap="round" points={pts.join(' ')} />
    </svg>
  );
}

export function Dashboard() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { roleView } = useAuth();
  const [workflowId, setWorkflowId] = useState<string>('');
  const [range, setRange] = useState<string>('7d');
  const [currency, setCurrency] = useState<'USD' | 'INR'>('USD');
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [demoRunning, setDemoRunning] = useState(false);
  const [demoExecId, setDemoExecId] = useState<string | null>(null);

  const runLiveOcrDemo = async () => {
    setDemoRunning(true);
    setDemoExecId(null);
    try {
      const res = (await api.post('/pipeline/demo-ocr', { vessel_name: 'MV Pacific Horizon' })).data;
      setDemoExecId(res.executionId);
      await qc.invalidateQueries();
    } finally {
      setDemoRunning(false);
    }
  };

  const { data: workflows = [] } = useQuery({
    queryKey: ['workflows'],
    queryFn: async () => (await api.get('/workflows')).data,
  });

  const { data: metrics } = useQuery({
    queryKey: ['metrics', workflowId, range, roleView],
    queryFn: async () =>
      (await api.get('/dashboard/metrics', { params: { workflowId: workflowId || undefined, range, role: roleView } })).data,
    refetchInterval: autoRefresh ? 30000 : false,
  });

  const kpis = metrics?.kpis || {
    executions: { value: 0, delta: 0 },
    avgDurationSec: { value: 0, p95: 0, delta: 0 },
    tokensUsed: { value: 0, prompt: 0, completion: 0, delta: 0 },
    estCostUsd: { value: 0, savingsPct: 89.2, delta: 0, model: 'gpt-4o-mini' },
  };
  const split = metrics?.statusSplit || { ok: 0, failed: 0, successRate: 0 };
  const inrRate = Number(metrics?.usdToInrRate || 84.5);

  const cExec = useCountUp(kpis.executions.value);
  const cRate = useCountUp(split.successRate);
  const cDur = useCountUp(kpis.avgDurationSec.value);
  const cTok = useCountUp(kpis.tokensUsed.value);
  const cCost = useCountUp(kpis.estCostUsd.value);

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
      {/* Top Filter & Control Bar */}
      <section className="af-card fade-up p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">
            <span className="af-gt">Welcome back, {roleView}. Your marine workflows, at a glance.</span>
          </h1>
          <p className="text-xs text-[var(--mut)]">
            {metrics?.partsCount ?? 0} spare parts extracted · {metrics?.openTicketsCount ?? 0} open maintenance tickets
          </p>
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
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>

          <div className="inline-flex rounded-lg border border-[var(--bd)] overflow-hidden">
            {(['24h', '7d', '30d', '90d'] as const).map((r) => (
              <button
                key={r}
                onClick={() => setRange(r)}
                className={`px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  range === r ? 'bg-[var(--brand)]/20 text-[var(--brand)]' : 'text-[var(--mut)]'
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          <button
            onClick={() => setCurrency((c) => (c === 'USD' ? 'INR' : 'USD'))}
            className="cosmos-input text-xs font-semibold cursor-pointer"
          >
            {currency === 'USD' ? '$ USD' : '₹ INR'}
          </button>

          <button
            onClick={() => setAutoRefresh((v) => !v)}
            className={`cosmos-input text-xs font-semibold cursor-pointer ${
              autoRefresh ? 'border-[var(--brand)] text-[var(--brand)]' : ''
            }`}
          >
            ⟳ Auto 30s
          </button>

          <button
            onClick={runLiveOcrDemo}
            disabled={demoRunning}
            className="cosmos-input text-xs font-semibold cursor-pointer border-[var(--teal)]/60 text-[var(--teal)] flex items-center gap-1"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>{demoRunning ? 'Running OCR…' : '1-Click Live PP-OCR Demo'}</span>
          </button>

          <button onClick={() => navigate('/run')} className="af-btn-pri px-4 py-2 text-xs">
            ▶ Run & Upload
          </button>
        </div>
      </section>

      {demoExecId && (
        <div className="af-card p-3 flex items-center justify-between text-xs border-[var(--ok)]/40 bg-[var(--ok)]/10">
          <span className="text-[var(--ok)] font-semibold">
            ✔ Live PP-OCRv4 extracted parts & maintenance jobs from scanned PNG manual!
          </span>
          <Link to={`/executions/${demoExecId}`} className="font-bold text-[var(--brand)] no-underline">
            Inspect Execution #{demoExecId} ›
          </Link>
        </div>
      )}

      {/* 6-Card Animated KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="af-card af-card-hover fade-up p-4">
          <div className="text-xs text-[var(--mut)] font-semibold">Executions</div>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold tabular-nums">{Math.round(cExec)}</span>
            <span className={`text-xs font-semibold tabular-nums ${kpis.executions.delta >= 0 ? 'text-[var(--ok)]' : 'text-[var(--bad)]'}`}>
              {kpis.executions.delta >= 0 ? '▲' : '▼'} {Math.abs(kpis.executions.delta)}%
            </span>
          </div>
          <Sparkline data={execSpark.length ? execSpark : [0, 0]} id="sp1" />
        </div>

        <div className="af-card af-card-hover fade-up p-4">
          <div className="text-xs text-[var(--mut)] font-semibold">Success</div>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold tabular-nums">{cRate.toFixed(1)}%</span>
            <Link to="/executions?status=error" className="text-xs font-semibold text-[var(--bad)] no-underline">
              {split.failed} failed
            </Link>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[var(--bd)] mt-4 overflow-hidden">
            <div className="h-full bg-[var(--ok)]" style={{ width: `${split.successRate}%` }} />
          </div>
        </div>

        <div className="af-card af-card-hover fade-up p-4">
          <div className="text-xs text-[var(--mut)] font-semibold flex items-center">
            <span>Avg time</span>
            <MetricTooltip text="P95 means 95% of workflow runs finish faster than this duration." />
          </div>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold tabular-nums">{cDur.toFixed(2)}s</span>
            <span className="text-[11px] text-[var(--mut)] font-mono">P95: {Number(kpis.avgDurationSec.p95 || 0).toFixed(2)}s</span>
          </div>
          <Sparkline data={durSpark.length ? durSpark : [0, 0]} id="sp2" />
        </div>

        <div className="af-card af-card-hover fade-up p-4">
          <div className="text-xs text-[var(--mut)] font-semibold">Tokens</div>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold tabular-nums">{formatTokens(cTok)}</span>
            <span className="text-[11px] text-[var(--brand)] font-mono">
              {formatTokens(kpis.tokensUsed.prompt || 0)}p / {formatTokens(kpis.tokensUsed.completion || 0)}c
            </span>
          </div>
          <Sparkline data={tokSpark.length ? tokSpark : [0, 0]} id="sp3" />
        </div>

        <div className="af-card af-card-hover fade-up p-4">
          <div className="text-xs text-[var(--mut)] font-semibold flex items-center">
            <span>Est. cost</span>
            <MetricTooltip text="Savings compared to single-tier GPT-6 Sol ($2.50/$10.00 per 1M tokens)." />
          </div>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold tabular-nums">{formatCurrency(cCost, currency, inrRate)}</span>
            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-[var(--ok)]/15 text-[var(--ok)]">
              {kpis.estCostUsd.savingsPct ?? 89.2}% saved
            </span>
          </div>
          <div className="text-[11px] text-[var(--mut)] mt-2 truncate">Two-Tier: {kpis.estCostUsd.model}</div>
        </div>

        <div className="af-card af-card-hover fade-up p-4">
          <div className="text-xs text-[var(--mut)] font-semibold">Parts & Tickets</div>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-2xl font-bold tabular-nums">{metrics?.partsCount ?? 0}</span>
            <Link to="/marine" className="text-xs font-semibold text-[var(--brand)] no-underline">
              {metrics?.openTicketsCount ?? 0} open
            </Link>
          </div>
          <div className="text-[11px] text-[var(--mut)] mt-3">Extracted spares & PM jobs</div>
        </div>
      </section>

      {/* Fleet Vessel Readiness Strip */}
      {metrics?.vessels?.length > 0 && (
        <section className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {metrics.vessels.map((v: any) => (
            <div key={v.name} className="af-card p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold flex items-center gap-1.5">
                  <Anchor className="w-3.5 h-3.5 text-[var(--brand)]" />
                  <span>{v.name}</span>
                </div>
                <div className="text-[11px] text-[var(--mut)] mt-1 font-mono">
                  {v.partsCount} parts · {v.openJobsCount} open jobs
                </div>
              </div>
              <div className="text-right">
                <div className="text-lg font-bold tabular-nums text-[var(--ok)]">{v.readinessPct}%</div>
                <Link to="/marine" className="text-[11px] text-[var(--brand)] font-semibold no-underline">
                  Filter Fleet ›
                </Link>
              </div>
            </div>
          ))}
        </section>
      )}

      {/* 2x2 Interactive Charts Bento */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="af-card fade-up p-4">
          <h3 className="text-xs font-semibold text-[var(--mut)] mb-3">Executions per day (OK vs Failed)</h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics?.executionsPerDay || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--bd)" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: 'var(--mut)' }} />
                <YAxis tick={{ fontSize: 10, fill: 'var(--mut)' }} allowDecimals={false} />
                <Tooltip contentStyle={{ background: 'var(--card)', border: '1px solid var(--bd)', borderRadius: 8 }} />
                <Bar dataKey="ok" stackId="a" fill="var(--teal)" radius={[4, 4, 0, 0]} name="OK" />
                <Bar dataKey="failed" stackId="a" fill="var(--bad)" radius={[4, 4, 0, 0]} name="Failed" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="af-card fade-up p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold text-[var(--mut)]">Tokens per day</h3>
            <span className="text-[11px] text-[var(--mut)] font-mono">
              Peak: {peakDay ? peakDay.date.slice(5) : '—'}
            </span>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={metrics?.tokensPerDay || []}>
                <defs>
                  <linearGradient id="tokArea" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--brand)" stopOpacity={0.45} />
                    <stop offset="100%" stopColor="var(--brand)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--bd)" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: 'var(--mut)' }} />
                <YAxis tick={{ fontSize: 10, fill: 'var(--mut)' }} />
                <Tooltip contentStyle={{ background: 'var(--card)', border: '1px solid var(--bd)', borderRadius: 8 }} />
                <Area type="monotone" dataKey="tokens" stroke="var(--brand)" fill="url(#tokArea)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="af-card fade-up p-4">
          <h3 className="text-xs font-semibold text-[var(--mut)] mb-3">Duration trend (avg / p95 in seconds)</h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={metrics?.durationTrend || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--bd)" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: 'var(--mut)' }} />
                <YAxis tick={{ fontSize: 10, fill: 'var(--mut)' }} />
                <Tooltip contentStyle={{ background: 'var(--card)', border: '1px solid var(--bd)', borderRadius: 8 }} />
                <Line type="monotone" dataKey="avg" stroke="var(--brand)" strokeWidth={2} dot={false} name="Avg (s)" />
                <Line type="monotone" dataKey="p95" stroke="var(--indigo)" strokeWidth={2} dot={false} name="P95 (s)" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="af-card fade-up p-4 flex flex-col items-center justify-center">
          <h3 className="text-xs font-semibold text-[var(--mut)] mb-3 self-start">Status split</h3>
          <svg width="130" height="130" viewBox="0 0 110 110">
            <defs>
              <linearGradient id="donutGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="var(--teal)" />
                <stop offset="100%" stopColor="var(--brand)" />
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
            <text x="55" y="60" textAnchor="middle" fill="var(--tx)" fontSize="17" fontWeight="700">
              {split.successRate}%
            </text>
          </svg>
          <div className="flex items-center gap-4 mt-3 text-xs">
            <span className="text-[var(--ok)] font-semibold">{split.ok} OK</span>
            <Link to="/executions?status=error" className="text-[var(--bad)] font-semibold no-underline">
              {split.failed} Failed ›
            </Link>
          </div>
        </div>
      </section>

      {/* Recent Executions Card */}
      <section className="af-card fade-up p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-semibold text-[var(--mut)]">Recent executions</h3>
          <Link to="/executions" className="text-xs font-semibold text-[var(--brand)] no-underline">
            View all ›
          </Link>
        </div>

        {!metrics?.recentExecutions?.length ? (
          <div className="text-center py-8 text-xs text-[var(--mut)]">
            No executions recorded yet. Click <strong>Run workflow</strong> to trigger your first live run.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-[var(--mut)] border-b border-[var(--bd)]">
                  <th className="py-2 pr-3">ID</th>
                  <th className="py-2 pr-3">Started</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Duration</th>
                  <th className="py-2 pr-3">Tokens</th>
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
                    <td className="py-2.5 pr-3 text-[var(--mut)] tabular-nums">
                      {ex.started_at ? new Date(ex.started_at).toLocaleString() : '—'}
                    </td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          ex.status === 'success'
                            ? 'bg-[var(--ok)]/15 text-[var(--ok)]'
                            : 'bg-[var(--bad)]/15 text-[var(--bad)]'
                        }`}
                      >
                        {ex.status === 'success' ? '✔ OK' : '✖ Fail'}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono">{(ex.duration_ms / 1000).toFixed(2)}s</td>
                    <td className="py-2.5 pr-3 font-mono">{ex.total_tokens}</td>
                    <td className="py-2.5 text-right text-[var(--brand)] font-semibold">View ›</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
