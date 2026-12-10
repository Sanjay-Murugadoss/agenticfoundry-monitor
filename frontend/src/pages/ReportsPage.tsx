import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Download } from 'lucide-react';
import { api } from '../lib/api';
import { MetricCard } from '../components/MetricCard';
import { SkeletonLoader } from '../components/SkeletonLoader';

export function ReportsPage() {
  const [range, setRange] = useState('30d');
  const [vessel, setVessel] = useState('all');

  const { data, isLoading } = useQuery({
    queryKey: ['reports-summary', range, vessel],
    queryFn: async () => (await api.get('/reports/summary', { params: { range, vessel } })).data,
  });

  const exportCsv = () => {
    const base = api.defaults.baseURL || '/api';
    window.open(`${base}/reports/export.csv?range=${encodeURIComponent(range)}&vessel=${encodeURIComponent(vessel)}`, '_blank');
  };

  return (
    <div className="space-y-4">
      <div className="af-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--tx)] flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-[var(--brand)]" />
            <span>Operational & Compliance Reports</span>
          </h1>
          <p className="text-xs text-[var(--mut)] mt-1">
            Real database-backed fleet health, maintenance completion, OCR quality, and cost reports.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={range} onChange={(e) => setRange(e.target.value)} className="cosmos-input text-xs min-h-[44px]" aria-label="Report range">
            <option value="24h">Last 24h</option>
            <option value="7d">Last 7d</option>
            <option value="30d">Last 30d</option>
            <option value="90d">Last 90d</option>
          </select>
          <select value={vessel} onChange={(e) => setVessel(e.target.value)} className="cosmos-input text-xs min-h-[44px]" aria-label="Report vessel">
            <option value="all">All vessels</option>
            <option value="MV Pacific Horizon">MV Pacific Horizon</option>
            <option value="MT Ocean Vanguard">MT Ocean Vanguard</option>
            <option value="MV Coral Star">MV Coral Star</option>
          </select>
          <button onClick={exportCsv} className="af-btn-pri px-4 py-2.5 min-h-[44px] flex items-center gap-1.5 text-xs cursor-pointer">
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {isLoading ? (
        <SkeletonLoader rows={4} height={64} />
      ) : data ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <MetricCard
              label="Fleet Avg Readiness"
              value={`${data.fleet.avgReadinessPct}%`}
              sublabel={`${data.fleet.vesselCount} active vessels`}
            />
            <MetricCard
              label="Maintenance Completion"
              value={`${data.maintenance.completionRatePct}%`}
              sublabel={`${data.maintenance.completedJobs} done · ${data.maintenance.openJobs} open`}
            />
            <MetricCard
              label="OCR Avg Confidence"
              value={`${Math.round((data.ocrAndDocuments.avgConfidence || 0) * 100)}%`}
              sublabel={`${data.ocrAndDocuments.documentsProcessed} docs · ${data.ocrAndDocuments.totalPages} pages`}
            />
            <MetricCard
              label="Estimated LLM Cost"
              value={`$${Number(data.executionsAndCost.llmCostUsd || 0).toFixed(4)}`}
              sublabel={`Est. Savings: $${Number(data.executionsAndCost.estimatedSavingsUsd || 0).toFixed(4)}`}
            />
          </div>

          <div className="af-card p-5 space-y-3">
            <h2 className="text-sm font-bold text-[var(--tx)]">Engineer Workload Breakdown</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(data.maintenance.engineerWorkload || []).map((w: any) => (
                <div key={w.engineer} className="rounded-xl border border-[var(--bd)] bg-[var(--card2)] p-3.5">
                  <div className="text-sm font-bold text-[var(--tx)]">{w.engineer}</div>
                  <div className="mt-1 text-xs text-[var(--mut)]">
                    Open: <strong className="text-[var(--warn)]">{w.open}</strong> · Completed: <strong className="text-[var(--ok)]">{w.completed}</strong>
                  </div>
                </div>
              ))}
            </div>
            <div className="text-[11px] font-mono text-[var(--mut)] pt-2">
              Generated at: {new Date(data.generatedAt).toLocaleString()}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
