import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Anchor, Cpu, FileText, ShieldCheck, Wrench } from 'lucide-react';
import { api } from '../lib/api';
import { SkeletonLoader } from '../components/SkeletonLoader';
import { StatusBadge } from '../components/StatusBadge';
import { EmptyState } from '../components/EmptyState';

export function FleetPage() {
  const [selectedVessel, setSelectedVessel] = useState<string>('');

  const { data: vesselsData, isLoading } = useQuery({
    queryKey: ['vessels'],
    queryFn: async () => (await api.get('/vessels')).data,
  });

  const { data: parts = [] } = useQuery({
    queryKey: ['fleet-parts', selectedVessel],
    queryFn: async () =>
      (await api.get('/parts', { params: { vessel: selectedVessel || 'all' } })).data,
  });

  const { data: jobs = [] } = useQuery({
    queryKey: ['fleet-jobs', selectedVessel],
    queryFn: async () =>
      (await api.get('/maintenance', { params: { vessel: selectedVessel || 'all' } })).data,
  });

  const { data: docsData } = useQuery({
    queryKey: ['fleet-docs', selectedVessel],
    queryFn: async () =>
      (await api.get('/documents', { params: { vessel: selectedVessel || 'all' } })).data,
  });

  const { data: eqData } = useQuery({
    queryKey: ['fleet-equipment', selectedVessel],
    queryFn: async () =>
      (await api.get('/equipment', { params: { vessel: selectedVessel || 'all' } })).data,
  });

  const vessels = vesselsData?.items || [];
  const activeVessel = vessels.find((v: any) => v.name === selectedVessel) || vessels[0];
  const docs = docsData?.items || [];
  const equipment = eqData?.items || [];

  return (
    <div className="space-y-4">
      <div className="af-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--tx)] flex items-center gap-2">
            <Anchor className="w-5 h-5 text-[var(--brand)]" />
            <span>Fleet Registry & Vessel Operations</span>
          </h1>
          <p className="text-xs text-[var(--mut)] mt-1">
            Select a vessel to inspect readiness, IMO profile, spare parts, maintenance tasks, and indexed manuals.
          </p>
        </div>
        <Link to="/run" className="af-btn-pri px-4 py-2.5 min-h-[44px] inline-flex items-center justify-center text-xs no-underline">
          + Upload Vessel Manual
        </Link>
      </div>

      {isLoading ? (
        <SkeletonLoader rows={3} height={72} />
      ) : vessels.length === 0 ? (
        <EmptyState
          title="No vessels registered"
          description="Vessels will appear here once seeded or added."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {vessels.map((v: any) => {
            const isSel = (activeVessel?.name || '') === v.name;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => setSelectedVessel(v.name)}
                className={`af-card p-4 text-left transition-all cursor-pointer min-h-[48px] ${
                  isSel ? 'border-[var(--brand)] ring-1 ring-[var(--brand)]/40' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[var(--tx)]">{v.name}</span>
                  <StatusBadge status={v.status || 'active'} />
                </div>
                <div className="mt-1 text-[11px] font-mono text-[var(--mut)]">
                  {[v.imoNumber, v.vesselType, v.flagState].filter(Boolean).join(' · ')}
                </div>
                <div className="mt-3 flex items-center justify-between text-xs">
                  <span className="text-[var(--mut)]">Readiness</span>
                  <span className="font-bold tabular-nums text-[var(--ok)]">{v.readinessScore}%</span>
                </div>
                <div className="mt-1.5 w-full h-2 rounded-full bg-[var(--bd)] overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${v.readinessScore}%`, background: 'linear-gradient(90deg, var(--teal), var(--brand))' }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      )}

      {activeVessel && (
        <div className="af-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--bd)] pb-3">
            <div>
              <h2 className="text-base font-bold text-[var(--tx)]">{activeVessel.name} — Unified Profile</h2>
              <p className="text-xs text-[var(--mut)]">
                {activeVessel.imoNumber || 'IMO Pending'} · {activeVessel.vesselType} · Flag: {activeVessel.flagState}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="cosmos-input py-1 px-2.5">Equipment: {equipment.length}</span>
              <span className="cosmos-input py-1 px-2.5">Parts: {parts.length}</span>
              <span className="cosmos-input py-1 px-2.5">Jobs: {jobs.length}</span>
              <span className="cosmos-input py-1 px-2.5">Docs: {docs.length}</span>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold text-[var(--mut)] flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-[var(--brand)]" />
              <span>Equipment Registry</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {equipment.map((eq: any) => (
                <div key={eq.id} className="rounded-lg border border-[var(--bd)] bg-[var(--card2)] p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[var(--tx)]">{eq.name}</span>
                    <StatusBadge status={eq.status} />
                  </div>
                  <div className="text-[11px] text-[var(--mut)]">{eq.manufacturer} · {eq.modelNumber}</div>
                  <div className="text-[11px] font-mono text-[var(--brand)]">S/N: {eq.serialNumber}</div>
                </div>
              ))}
              {equipment.length === 0 && <p className="text-xs text-[var(--mut)]">No equipment registered for this vessel.</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="space-y-2">
              <div className="text-xs font-bold text-[var(--mut)] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[var(--teal)]" />
                <span>Recent Spare Parts</span>
              </div>
              {parts.slice(0, 4).map((p: any) => (
                <div key={p.id} className="rounded-lg border border-[var(--bd)] bg-[var(--card2)] p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[var(--brand)]">{p.part_number}</span>
                    <StatusBadge status={p.criticality} />
                  </div>
                  <div className="mt-1 font-medium text-[var(--tx)]">{p.part_name}</div>
                </div>
              ))}
              {parts.length === 0 && <p className="text-xs text-[var(--mut)]">No parts extracted yet.</p>}
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-[var(--mut)] flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5 text-[var(--indigo)]" />
                <span>Maintenance Tasks</span>
              </div>
              {jobs.slice(0, 4).map((j: any) => (
                <div key={j.id} className="rounded-lg border border-[var(--bd)] bg-[var(--card2)] p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold">{j.job_code}</span>
                    <StatusBadge status={j.status} />
                  </div>
                  <div className="mt-1 font-medium text-[var(--tx)]">{j.job_title}</div>
                  <div className="mt-1 text-[11px] text-[var(--mut)]">Engineer: {j.assigned_engineer} · {j.frequency}</div>
                </div>
              ))}
              {jobs.length === 0 && <p className="text-xs text-[var(--mut)]">No maintenance tasks yet.</p>}
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-[var(--mut)] flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-[var(--brand)]" />
                <span>Ship Manuals & Docs</span>
              </div>
              {docs.slice(0, 4).map((d: any) => (
                <div key={d.id} className="rounded-lg border border-[var(--bd)] bg-[var(--card2)] p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold truncate">{d.filename}</span>
                    <StatusBadge status={d.verificationStatus} />
                  </div>
                  <div className="mt-1 text-[11px] text-[var(--mut)]">
                    {d.pageCount} page(s) · {Math.round((d.avgConfidence || 0) * 100)}% conf
                  </div>
                </div>
              ))}
              {docs.length === 0 && <p className="text-xs text-[var(--mut)]">No manuals uploaded for this vessel yet.</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
