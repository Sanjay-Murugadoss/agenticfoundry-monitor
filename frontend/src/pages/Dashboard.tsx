import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, Anchor, CheckCircle2, Clock, DollarSign, FileText, ShieldAlert, Upload, Wrench, Zap } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatCurrency } from '../lib/format';
import { MetricCard } from '../components/MetricCard';
import { MetricTooltip } from '../components/MetricTooltip';
import { OnboardingChecklist } from '../components/OnboardingChecklist';

function useCountUp(target: number, duration = 700) {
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
    estCostUsd: { value: 0, savingsPct: 89.2, delta: 0, model: 'gpt-6-luna' },
  };
  const split = metrics?.statusSplit || { ok: 0, failed: 0, successRate: 0 };
  const inrRate = Number(metrics?.usdToInrRate || 84.5);

  const cExec = useCountUp(kpis.executions.value);
  const cRate = useCountUp(split.successRate);
  const cDur = useCountUp(kpis.avgDurationSec.value);
  const cCost = useCountUp(kpis.estCostUsd.value);

  const radius = 44;
  const circ = 2 * Math.PI * radius;
  const dashOffset = circ - (split.successRate / 100) * circ;

  return (
    <div className="space-y-4">
      {/* Hero Card */}
      <section className="af-card fade-up p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              Welcome back, {roleView}.
            </h1>
            <p className="text-lg font-semibold text-[var(--mut)]">
              Your fleet at a glance.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={runLiveOcrDemo}
              disabled={demoRunning}
              className="af-btn-pri px-4 py-2 text-xs flex items-center gap-1.5"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>{demoRunning ? 'Running PP-OCRv4…' : '1-Click Live PP-OCR Demo'}</span>
            </button>
            <button
              onClick={() => navigate('/run')}
              className="cosmos-input px-4 py-2 text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:border-[var(--brand)]"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Ship Manual</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start lg:self-center">
          <select
            value={workflowId}
            onChange={(e) => setWorkflowId(e.target.value)}
            className="cosmos-input text-xs"
            aria-label="Workflow filter"
          >
            <option value="">All vessels & workflows</option>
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
            ⟳ 30s
          </button>
        </div>
      </section>

      {demoExecId && (
        <div className="af-card p-3.5 flex items-center justify-between text-xs border-[var(--ok)]/40 bg-[var(--ok)]/10">
          <span className="text-[var(--ok)] font-semibold">
            ✔ Live PP-OCRv4 extracted spare parts & maintenance jobs from scanned PNG manual!
          </span>
          <Link to={`/executions/${demoExecId}`} className="font-bold text-[var(--brand)] no-underline">
            Inspect Execution #{demoExecId} ›
          </Link>
        </div>
      )}

      <OnboardingChecklist
        hasExecutions={(kpis.executions.value || 0) > 0}
        hasParts={(metrics?.partsCount || 0) > 0}
      />

      {/* 4 Big Friendly KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="af-card af-card-hover fade-up p-5">
          <div className="text-xs text-[var(--mut)] font-semibold flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-[var(--brand)]" />
            <span>Total Executions</span>
          </div>
          <div className="text-3xl font-bold tabular-nums mt-1.5">{Math.round(cExec)}</div>
          <div className={`text-xs font-semibold tabular-nums mt-2 ${kpis.executions.delta >= 0 ? 'text-[var(--ok)]' : 'text-[var(--bad)]'}`}>
            {kpis.executions.delta >= 0 ? '▲' : '▼'} {Math.abs(kpis.executions.delta)}% vs prior
          </div>
        </div>

        <div className="af-card af-card-hover fade-up p-5">
          <div className="text-xs text-[var(--mut)] font-semibold flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--ok)]" />
            <span>Success Rate</span>
          </div>
          <div className="text-3xl font-bold tabular-nums mt-1.5">{cRate.toFixed(1)}%</div>
          <div className="text-xs text-[var(--mut)] mt-2">
            <Link to="/executions?status=error" className="text-[var(--bad)] font-semibold no-underline">
              {split.failed} failed
            </Link>
            <span> · {metrics?.partsCount ?? 0} parts extracted</span>
          </div>
        </div>

        <div className="af-card af-card-hover fade-up p-5">
          <div className="text-xs text-[var(--mut)] font-semibold flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[var(--indigo)]" />
            <span>Avg Latency</span>
            <MetricTooltip text="P95 means 95% of workflow runs finish faster than this duration." />
          </div>
          <div className="text-3xl font-bold tabular-nums mt-1.5">{cDur.toFixed(1)} s</div>
          <div className="text-xs text-[var(--mut)] font-mono mt-2">
            P95: {Number(kpis.avgDurationSec.p95 || 0).toFixed(1)} s
          </div>
        </div>

        <div className="af-card af-card-hover fade-up p-5">
          <div className="text-xs text-[var(--mut)] font-semibold flex items-center gap-1.5">
            <DollarSign className="w-3.5 h-3.5 text-[var(--teal)]" />
            <span>LLM Cost & Savings</span>
            <MetricTooltip text="Two-Tier routing uses GPT-6 Luna (90%) + GPT-6 Sol (10%) vs 100% Sol baseline." />
          </div>
          <div className="text-3xl font-bold tabular-nums mt-1.5">{formatCurrency(cCost, currency, inrRate)}</div>
          <div className="text-xs font-semibold text-[var(--ok)] mt-2">
            {kpis.estCostUsd.savingsPct ?? 89.2}% Saved · Two-Tier
          </div>
        </div>
      </section>

      {/* Secondary Marine & Document Intelligence Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <MetricCard
          label="Documents Processed"
          value={metrics?.totalDocuments ?? 0}
          sublabel={`${metrics?.totalPages ?? 0} total pages indexed`}
          icon={<FileText className="w-3.5 h-3.5" />}
          tooltip="Total ship manuals and engineering sheets processed through the 6-Agent pipeline."
          onClick={() => navigate('/executions')}
        />
        <MetricCard
          label="Spare Parts Extracted"
          value={metrics?.partsCount ?? 0}
          sublabel="Structured P/N & criticality"
          icon={<Anchor className="w-3.5 h-3.5" />}
          accentColor="var(--teal)"
          onClick={() => navigate('/marine')}
        />
        <MetricCard
          label="Maintenance Jobs"
          value={metrics?.jobsCount ?? 0}
          sublabel={`${metrics?.openTicketsCount ?? 0} open tickets`}
          icon={<Wrench className="w-3.5 h-3.5" />}
          accentColor="var(--indigo)"
          onClick={() => navigate('/marine')}
        />
        <MetricCard
          label="Pending Reviews"
          value={metrics?.reviewQueueCount ?? 0}
          sublabel="Quality fallout gate"
          icon={<ShieldAlert className="w-3.5 h-3.5" />}
          accentColor="var(--warn)"
          onClick={() => navigate('/review')}
        />
      </section>

      {/* Vessel Readiness Bento Cards */}
      {metrics?.vessels?.length > 0 && (
        <section className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {metrics.vessels.map((v: any) => (
            <div key={v.name} className="af-card p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold flex items-center gap-1.5">
                  <Anchor className="w-3.5 h-3.5 text-[var(--brand)]" />
                  <span>{v.name}</span>
                </span>
                <Link to="/marine" className="text-[11px] text-[var(--brand)] font-semibold no-underline">
                  View ›
                </Link>
              </div>
              {(v.imoNumber || v.flagState) && (
                <div className="text-[11px] font-mono text-[var(--mut)]">
                  {[v.imoNumber, v.vesselType, v.flagState].filter(Boolean).join(' · ')}
                </div>
              )}
              <div className="text-xl font-bold tabular-nums text-[var(--ok)]">
                {v.readinessPct}% Ready
              </div>
              <div className="w-full h-2 rounded-full bg-[var(--bd)] overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${v.readinessPct}%`,
                    background: 'linear-gradient(90deg, var(--teal), var(--brand))',
                  }}
                />
              </div>
              <div className="text-[11px] text-[var(--mut)] font-mono">
                {v.partsCount} spare parts · {v.openJobsCount} active tickets
              </div>
            </div>
          ))}
        </section>
      )}

      {/* Charts Row: Executions per day + Success vs Fallout */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="af-card fade-up p-5 lg:col-span-2">
          <h3 className="text-xs font-semibold text-[var(--mut)] mb-3">Executions per day</h3>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics?.executionsPerDay || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--bd)" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: 'var(--mut)' }} />
                <YAxis tick={{ fontSize: 10, fill: 'var(--mut)' }} allowDecimals={false} />
                <Tooltip contentStyle={{ background: 'var(--card)', border: '1px solid var(--bd)', borderRadius: 8 }} />
                <Bar dataKey="ok" stackId="a" fill="var(--teal)" radius={[4, 4, 0, 0]} name="Success" />
                <Bar dataKey="failed" stackId="a" fill="var(--bad)" radius={[4, 4, 0, 0]} name="Fallout / Failed" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="af-card fade-up p-5 flex flex-col items-center justify-center">
          <h3 className="text-xs font-semibold text-[var(--mut)] mb-3 self-start">Success vs Fallout</h3>
          <svg width="140" height="140" viewBox="0 0 110 110">
            <defs>
              <linearGradient id="donutGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="var(--teal)" />
                <stop offset="100%" stopColor="var(--brand)" />
              </linearGradient>
            </defs>
            <circle cx="55" cy="55" r={radius} fill="none" stroke="var(--bd)" strokeWidth="11" />
            <circle
              cx="55"
              cy="55"
              r={radius}
              fill="none"
              stroke="url(#donutGrad)"
              strokeWidth="11"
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
            <span className="text-[var(--ok)] font-semibold">{split.ok} Success</span>
            <Link to="/review" className="text-[var(--warn)] font-semibold no-underline">
              {metrics?.reviewQueueCount ?? 0} Fallout ›
            </Link>
          </div>
        </div>
      </section>

      {/* Recent Executions */}
      <section className="af-card fade-up p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-semibold text-[var(--mut)]">Recent executions</h3>
          <Link to="/executions" className="text-xs font-semibold text-[var(--brand)] no-underline">
            View all ›
          </Link>
        </div>

        {!metrics?.recentExecutions?.length ? (
          <div className="text-center py-8 text-xs text-[var(--mut)]">
            No executions recorded yet. Click <strong>1-Click Live PP-OCR Demo</strong> above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-[var(--mut)] border-b border-[var(--bd)]">
                  <th className="py-2 pr-3">ID</th>
                  <th className="py-2 pr-3">Vessel / Workflow</th>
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
                    <td className="py-2.5 pr-3">{ex.workflow_name}</td>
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
                    <td className="py-2.5 text-right text-[var(--brand)] font-semibold">Inspect ›</td>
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
