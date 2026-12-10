import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Cpu, Database, FileSearch, Layers, ShieldCheck, Ticket } from 'lucide-react';
import { api } from '../lib/api';
import { formatTokens } from '../lib/format';

const AGENTS = [
  { step: '1. Ingestion Agent', desc: 'Receives webhooks, emails, & vessel docs', icon: Layers },
  { step: '2. OCR Agent', desc: 'Mistral OCR layout & table extraction', icon: FileSearch },
  { step: '3. Extraction Agent', desc: 'Structured JSON classification & entities', icon: Cpu },
  { step: '4. Quality Agent', desc: 'Confidence scoring & fallout gating', icon: ShieldCheck },
  { step: '5. Ticketing Agent', desc: 'ServiceNow / Jira / Freshdesk / Zoho', icon: Ticket },
];

export function AgenticPipelinePage() {
  const { data: metrics } = useQuery({
    queryKey: ['metrics-pipeline'],
    queryFn: async () => (await api.get('/dashboard/metrics', { params: { range: '30d' } })).data,
  });

  const liveTokens = Number(metrics?.kpis?.tokensUsed?.value || 0);
  const [simTokens, setSimTokens] = useState<number>(1_000_000);
  const effectiveTokens = liveTokens > 0 ? liveTokens : simTokens;

  // Two-tier: 90% GPT-6 Luna ($0.10/$0.50 -> avg ~$0.30/1M) + 10% GPT-6 Sol ($2.50/$10.00 -> avg ~$6.25/1M)
  const singleTierCost = (effectiveTokens / 1_000_000) * 6.25;
  const twoTierCost = (effectiveTokens / 1_000_000) * (0.9 * 0.30 + 0.1 * 6.25);
  const savedPct = singleTierCost > 0 ? (((singleTierCost - twoTierCost) / singleTierCost) * 100).toFixed(1) : '85.6';

  return (
    <div className="space-y-4">
      <section className="af-card p-5">
        <h1 className="text-lg font-bold">
          <span className="af-gt">6-Agent Maritime Pipeline & Two-Tier Router</span>
        </h1>
        <p className="text-xs text-[var(--mut)] mt-1">
          Visual blueprint of the AgenticFoundry orchestration pipeline and live cost-routing economics.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mt-5">
          {AGENTS.map((ag, i) => {
            const Icon = ag.icon;
            return (
              <div key={ag.step} className="p-3.5 rounded-xl bg-[var(--card2)] border border-[var(--bd)] relative">
                <div className="flex items-center justify-between mb-2">
                  <Icon className="w-4 h-4 text-[var(--brand)]" />
                  {i < AGENTS.length - 1 && <ArrowRight className="w-3.5 h-3.5 text-[var(--mut)] hidden lg:block" />}
                </div>
                <div className="text-xs font-bold">{ag.step}</div>
                <div className="text-[11px] text-[var(--mut)] mt-1">{ag.desc}</div>
              </div>
            );
          })}
        </div>

        <div className="mt-3 p-3.5 rounded-xl bg-[var(--card2)] border border-[var(--bd)] flex items-center gap-3">
          <Database className="w-4 h-4 text-[var(--teal)] shrink-0" />
          <div className="text-xs">
            <strong>6. Knowledge Agent (Parallel RAG):</strong> Indexes resolved tickets and ship manuals into Vector DB for instant operator recall.
          </div>
        </div>
      </section>

      <section className="af-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold">Two-Tier LLM Cost Simulator</h2>
            <p className="text-xs text-[var(--mut)]">
              90% standard runs routed to <strong>GPT-6 Luna</strong> ($0.10/$0.50 per 1M) + 10% complex fallback to <strong>GPT-6 Sol</strong> ($2.50/$10.00 per 1M).
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-[var(--ok)]/15 text-[var(--ok)]">
            {savedPct}% Cost Saved
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div>
            <span className="text-[var(--mut)]">Token Volume ({liveTokens > 0 ? 'Live 30d DB' : 'Simulated'}): </span>
            <strong className="font-mono">{formatTokens(effectiveTokens)}</strong>
          </div>
          {liveTokens === 0 && (
            <input
              type="range"
              min={100000}
              max={10000000}
              step={100000}
              value={simTokens}
              onChange={(e) => setSimTokens(Number(e.target.value))}
              className="w-48"
            />
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-xl bg-[var(--card2)] border border-[var(--bd)]">
            <div className="text-xs text-[var(--mut)]">Single-Tier Baseline (GPT-6 Sol)</div>
            <div className="text-xl font-bold font-mono mt-1">${singleTierCost.toFixed(4)}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-[var(--card2)] border border-[var(--bd)]">
            <div className="text-xs text-[var(--mut)]">Two-Tier Routed Cost</div>
            <div className="text-xl font-bold font-mono text-[var(--ok)] mt-1">${twoTierCost.toFixed(4)}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-[var(--card2)] border border-[var(--bd)]">
            <div className="text-xs text-[var(--mut)]">Net Savings</div>
            <div className="text-xl font-bold font-mono text-[var(--brand)] mt-1">
              ${(singleTierCost - twoTierCost).toFixed(4)} ({savedPct}%)
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
