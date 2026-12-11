import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Copy,
  Database,
  FlaskConical,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { api, formatApiError } from '../lib/api';
import { MetricCard } from '../components/MetricCard';
import { StatusBadge } from '../components/StatusBadge';
import { SkeletonLoader } from '../components/SkeletonLoader';

export function TestingCentrePage() {
  const qc = useQueryClient();
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'bad'; text: string } | null>(null);
  const [activeRun, setActiveRun] = useState<any | null>(null);

  const { data: status, isLoading } = useQuery({
    queryKey: ['testing-status'],
    queryFn: async () => (await api.get('/testing/status')).data,
  });

  const refreshAll = async () => {
    await qc.invalidateQueries();
  };

  const switchMode = async (mode: 'demo_mock' | 'live_gemini') => {
    setBusyAction(`mode-${mode}`);
    setBanner(null);
    try {
      await api.post('/testing/mode', { mode });
      setBanner({
        type: 'ok',
        text: mode === 'demo_mock' ? 'Switched to DEMO / MOCK MODE (zero Gemini API charges).' : 'Switched to LIVE GEMINI TEST MODE.',
      });
      await refreshAll();
    } catch (err: any) {
      setBanner({ type: 'bad', text: formatApiError(err) });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDemoAction = async (action: 'generate' | 'reset') => {
    setBusyAction(action);
    setBanner(null);
    try {
      const res = (await api.post(`/testing/demo/${action}`)).data;
      setBanner({
        type: 'ok',
        text: `Demo dataset ${action === 'reset' ? 'reset' : 'ready'}: ${res.counts?.parts ?? 0} parts, ${res.counts?.jobs ?? 0} jobs, ${res.counts?.documents ?? 0} manuals, ${res.counts?.executions ?? 0} executions.`,
      });
      await refreshAll();
    } catch (err: any) {
      setBanner({ type: 'bad', text: formatApiError(err) });
    } finally {
      setBusyAction(null);
    }
  };

  const handleGeminiTest = async () => {
    setBusyAction('gemini-test');
    setBanner(null);
    try {
      const res = (await api.post('/testing/gemini/test')).data;
      setBanner({
        type: res.ok ? 'ok' : 'bad',
        text: res.ok
          ? `Gemini connected (${res.model}, ${res.latencyMs}ms)`
          : `Gemini test failed: ${res.error}`,
      });
      await refreshAll();
    } catch (err: any) {
      setBanner({ type: 'bad', text: formatApiError(err) });
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetUsage = async () => {
    setBusyAction('reset-usage');
    try {
      await api.post('/testing/gemini/reset-usage');
      setBanner({ type: 'ok', text: 'Daily Gemini test usage counters reset to $0.00.' });
      await refreshAll();
    } finally {
      setBusyAction(null);
    }
  };

  const handleRunSuite = async (suite: string) => {
    setBusyAction(`run-${suite}`);
    setBanner(null);
    try {
      const res = (await api.post('/testing/run', { suite })).data;
      setActiveRun(res);
      setBanner({
        type: res.passed === res.total ? 'ok' : 'bad',
        text: `Suite '${suite}' finished: ${res.passed}/${res.total} passed.`,
      });
      await refreshAll();
    } catch (err: any) {
      setBanner({ type: 'bad', text: formatApiError(err) });
    } finally {
      setBusyAction(null);
    }
  };

  if (isLoading) return <SkeletonLoader rows={5} height={56} />;

  const mode = status?.testingMode || 'demo_mock';
  const gem = status?.gemini || {};
  const counts = status?.mockData?.counts || {};
  const displayRun = activeRun || status?.lastTestRuns?.[0] || null;

  return (
    <div className="space-y-4">
      {/* Header + Environment Switcher */}
      <section className="af-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[var(--tx)] flex items-center gap-2">
            <FlaskConical className="w-5 h-5 text-[var(--brand)]" />
            <span>Testing & Gemini Command Centre</span>
          </h1>
          <p className="text-xs text-[var(--mut)] mt-1">
            Isolated testing environment for synthetic marine data, PP-OCRv4 benchmarks, 30-question RAG evaluation, and Gemini Flash-Lite.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => switchMode('demo_mock')}
            className={`px-3.5 py-2 min-h-[44px] rounded-lg text-xs font-bold border cursor-pointer ${
              mode === 'demo_mock'
                ? 'border-[var(--ok)] bg-[var(--ok)]/15 text-[var(--ok)]'
                : 'border-[var(--bd)] text-[var(--mut)]'
            }`}
          >
            Mode A: Demo / Mock (Free)
          </button>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={() => switchMode('live_gemini')}
            className={`px-3.5 py-2 min-h-[44px] rounded-lg text-xs font-bold border cursor-pointer ${
              mode === 'live_gemini'
                ? 'border-[var(--brand)] bg-[var(--brand)]/15 text-[var(--brand)]'
                : 'border-[var(--bd)] text-[var(--mut)]'
            }`}
          >
            Mode B: Live Gemini Test
          </button>
        </div>
      </section>

      {banner && (
        <div
          className={`af-card p-3.5 text-xs font-semibold flex items-center justify-between gap-2 ${
            banner.type === 'ok'
              ? 'border-[var(--ok)]/40 bg-[var(--ok)]/10 text-[var(--ok)]'
              : 'border-[var(--bad)]/40 bg-[var(--bad)]/10 text-[var(--bad)]'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => navigator.clipboard.writeText(banner.text)}
            className="cosmos-input px-2 py-1 text-[11px] flex items-center gap-1 cursor-pointer"
          >
            <Copy className="w-3 h-3" /> Copy
          </button>
        </div>
      )}

      {/* Health & Status Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <MetricCard
          label="Demo Dataset"
          value={status?.mockData?.ready ? 'READY' : 'EMPTY'}
          sublabel={`${counts.parts ?? 0} parts · ${counts.jobs ?? 0} jobs · ${counts.executions ?? 0} runs`}
          icon={<Database className="w-3.5 h-3.5" />}
        />
        <MetricCard
          label="Gemini API"
          value={gem.configured ? gem.connectionStatus?.toUpperCase() : 'KEY NOT SET'}
          sublabel={`Model: ${gem.model || 'gemini-3.5-flash-lite'}`}
          icon={<Sparkles className="w-3.5 h-3.5" />}
          accentColor="var(--teal)"
        />
        <MetricCard
          label="Gemini Daily Usage"
          value={gem.requestsCount > 0 ? `$${Number(gem.estimatedCostUsd || 0).toFixed(5)}` : '$0.00000'}
          sublabel={`In: ${gem.inputTokens ?? 0} · Out: ${gem.outputTokens ?? 0} · Rem: $${Number(gem.budgetRemainingUsd ?? 1).toFixed(2)}`}
        />
        <MetricCard
          label="OCR & RAG Engine"
          value={`${status?.rag?.indexedChunks ?? 0} chunks`}
          sublabel={status?.ocr?.engine || 'PP-OCRv4'}
        />
      </section>

      {/* Action Controls */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="af-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[var(--tx)]">Demo Data & Gemini Controls</h2>
            <StatusBadge status={mode === 'demo_mock' ? 'ok' : 'info'} label={mode === 'demo_mock' ? 'DEMO DATA MODE' : 'LIVE GEMINI'} />
          </div>
          <p className="text-xs text-[var(--mut)]">
            Demo records are strictly tagged (`DEMO-` / `[DEMO]`). Resetting demo data never touches real user uploads.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => handleDemoAction('generate')}
              disabled={Boolean(busyAction)}
              className="af-btn-pri px-3.5 py-2 min-h-[44px] text-xs cursor-pointer"
            >
              {busyAction === 'generate' ? 'Generating…' : 'Generate 100+ Demo Records'}
            </button>
            <button
              onClick={() => handleDemoAction('reset')}
              disabled={Boolean(busyAction)}
              className="cosmos-input px-3.5 py-2 min-h-[44px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Demo Data
            </button>
            <button
              onClick={handleGeminiTest}
              disabled={Boolean(busyAction)}
              className="cosmos-input px-3.5 py-2 min-h-[44px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Test Gemini Connection
            </button>
            <button
              onClick={handleResetUsage}
              disabled={Boolean(busyAction)}
              className="cosmos-input px-3.5 py-2 min-h-[44px] text-xs font-semibold cursor-pointer"
            >
              Reset Usage Counters
            </button>
          </div>
          {gem.lastError && (
            <div className="text-[11px] font-mono text-[var(--bad)] bg-[var(--bad)]/10 rounded-lg p-2.5">
              Last Gemini Error: {gem.lastError}
            </div>
          )}
        </div>

        <div className="af-card p-5 space-y-3">
          <h2 className="text-sm font-bold text-[var(--tx)]">Automated Test Suites</h2>
          <p className="text-xs text-[var(--mut)]">
            Run real backend OCR benchmarks, 30-question RAG citation evaluation, 6-agent checks, and Gemini live verification.
          </p>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'all', label: 'Run All Tests' },
              { id: 'ocr', label: 'OCR Benchmark' },
              { id: 'rag', label: '30-Q RAG Suite' },
              { id: 'agents', label: '6-Agent & Marine' },
              { id: 'gemini', label: 'Gemini Live' },
            ].map((s) => (
              <button
                key={s.id}
                onClick={() => handleRunSuite(s.id)}
                disabled={Boolean(busyAction)}
                className={`${s.id === 'all' ? 'af-btn-pri' : 'cosmos-input'} px-3.5 py-2 min-h-[44px] text-xs font-semibold flex items-center gap-1.5 cursor-pointer`}
              >
                <Play className="w-3.5 h-3.5" />
                <span>{busyAction === `run-${s.id}` ? 'Running…' : s.label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Latest Test Execution Results */}
      {displayRun && (
        <section className="af-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--bd)] pb-3">
            <div>
              <h2 className="text-sm font-bold text-[var(--tx)]">
                Latest Suite Result — {displayRun.passed}/{displayRun.total} Passed
              </h2>
              <p className="text-[11px] font-mono text-[var(--mut)]">
                Mode: {displayRun.testingMode} · Ran at: {new Date(displayRun.runAt).toLocaleString()}
              </p>
            </div>
            <StatusBadge status={displayRun.passed === displayRun.total ? 'ok' : 'warn'} />
          </div>

          <div className="space-y-3">
            {(displayRun.suites || []).map((s: any, idx: number) => (
              <div key={idx} className="rounded-xl border border-[var(--bd)] bg-[var(--card2)] p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="uppercase tracking-wider">{s.suite}</span>
                  <span className="font-mono">
                    {s.passed}/{s.total} passed · {s.durationMs}ms
                  </span>
                </div>
                {s.metrics && (
                  <div className="text-[11px] font-mono text-[var(--mut)]">
                    {JSON.stringify(s.metrics)}
                  </div>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
                  {(s.cases || []).map((c: any, cIdx: number) => (
                    <div key={cIdx} className="af-card p-2.5 text-xs flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{c.name || c.question}</div>
                        {c.citedManual && (
                          <div className="text-[11px] text-[var(--mut)] truncate">
                            Cited: {c.citedManual} p.{c.citedPage} (score {c.topScore})
                          </div>
                        )}
                        {c.error && <div className="text-[11px] text-[var(--bad)]">{c.error}</div>}
                      </div>
                      {c.passed ? (
                        <CheckCircle2 className="w-4 h-4 text-[var(--ok)] shrink-0" />
                      ) : (
                        <XCircle className="w-4 h-4 text-[var(--bad)] shrink-0" />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
