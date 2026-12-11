import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FileText, Search, UploadCloud } from 'lucide-react';
import { api } from '../lib/api';
import { useDebounce } from '../lib/useDebounce';
import { EmptyState } from '../components/EmptyState';
import { MetricCard } from '../components/MetricCard';
import { SkeletonLoader } from '../components/SkeletonLoader';
import { StatusBadge } from '../components/StatusBadge';

export function DocumentsPage() {
  const [vessel, setVessel] = useState('all');
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);

  const { data, isLoading } = useQuery({
    queryKey: ['documents', vessel, status, debouncedSearch],
    queryFn: async () =>
      (await api.get('/documents', { params: { vessel, status, search: debouncedSearch || undefined } })).data,
  });

  const { data: ocrQuality } = useQuery({
    queryKey: ['ocr-quality'],
    queryFn: async () => (await api.get('/ocr/quality')).data,
  });

  const items = data?.items || [];

  return (
    <div className="space-y-4">
      <div className="af-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--tx)] flex items-center gap-2">
            <FileText className="w-5 h-5 text-[var(--brand)]" />
            <span>Ship Manuals & Document Library</span>
          </h1>
          <p className="text-xs text-[var(--mut)] mt-1">
            Browse uploaded manuals, OCR confidence, verification gates, and source execution links.
          </p>
        </div>
        <Link to="/run" className="af-btn-pri px-4 py-2.5 min-h-[44px] inline-flex items-center justify-center gap-1.5 text-xs no-underline">
          <UploadCloud className="w-4 h-4" />
          <span>Upload Manual</span>
        </Link>
      </div>

      {ocrQuality && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <MetricCard
            label="Pages Processed"
            value={ocrQuality.pagesProcessed}
            sublabel={`${ocrQuality.totalDocuments} document(s)`}
          />
          <MetricCard
            label="Verified Documents"
            value={ocrQuality.verifiedDocuments}
            sublabel={`${ocrQuality.needsReviewDocuments} needs review · ${ocrQuality.rejectedDocuments} rejected`}
          />
          <MetricCard
            label="Avg OCR Confidence"
            value={`${Math.round((ocrQuality.avgConfidence || 0) * 100)}%`}
            sublabel="Confidence is a heuristic, not 100% accuracy"
          />
          <MetricCard
            label="Failed OCR Jobs"
            value={ocrQuality.failedJobs}
            sublabel={`${(ocrQuality.costByProvider || []).length} active provider(s)`}
          />
        </div>
      )}

      <div className="af-card p-3.5 flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[var(--mut)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search manual filename or vessel…"
            className="cosmos-input w-full pl-9 text-xs min-h-[44px]"
            aria-label="Search documents"
          />
        </div>
        <select value={vessel} onChange={(e) => setVessel(e.target.value)} className="cosmos-input text-xs min-h-[44px]" aria-label="Filter by vessel">
          <option value="all">All vessels</option>
          <option value="MV Pacific Horizon">MV Pacific Horizon</option>
          <option value="MT Ocean Vanguard">MT Ocean Vanguard</option>
          <option value="MV Coral Star">MV Coral Star</option>
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="cosmos-input text-xs min-h-[44px]" aria-label="Filter by verification status">
          <option value="all">All statuses</option>
          <option value="VERIFIED">Verified</option>
          <option value="NEEDS_REVIEW">Needs Review</option>
          <option value="REJECTED">Rejected</option>
        </select>
      </div>

      {isLoading ? (
        <SkeletonLoader rows={4} height={54} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No documents found"
          description="Upload a ship manual or run the 1-Click OCR demo to populate your document library."
          action={
            <Link to="/run" className="af-btn-pri px-4 py-2 text-xs no-underline">
              Open Upload & OCR Studio
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {items.map((d: any) => (
            <div key={d.id} className="af-card p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[var(--tx)] truncate">{d.filename}</div>
                  <div className="text-xs text-[var(--mut)]">{d.vesselName}</div>
                </div>
                <StatusBadge status={d.verificationStatus} />
              </div>
              <div className="grid grid-cols-3 gap-2 text-[11px] font-mono bg-[var(--card2)] rounded-lg p-2.5 border border-[var(--bd)]">
                <div>
                  <div className="text-[var(--mut)]">Pages</div>
                  <div className="font-bold text-[var(--tx)]">{d.pageCount}</div>
                </div>
                <div>
                  <div className="text-[var(--mut)]">Confidence</div>
                  <div className="font-bold text-[var(--tx)]">{Math.round((d.avgConfidence || 0) * 100)}%</div>
                </div>
                <div>
                  <div className="text-[var(--mut)]">Format</div>
                  <div className="font-bold uppercase text-[var(--tx)]">{d.docFormat}</div>
                </div>
              </div>
              <div className="flex items-center justify-between text-xs pt-1">
                <span className="text-[var(--mut)] truncate">{d.ocrProvider}</span>
                {d.executionId && (
                  <Link to={`/executions/${d.executionId}`} className="font-semibold text-[var(--brand)] no-underline">
                    Inspect Run ›
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
