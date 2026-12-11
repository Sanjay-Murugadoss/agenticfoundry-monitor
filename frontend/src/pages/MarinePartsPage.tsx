import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Download, Scale, Send } from 'lucide-react';
import { api, API_BASE_URL } from '../lib/api';
import { useDebounce } from '../lib/useDebounce';

export function MarinePartsPage() {
  const qc = useQueryClient();
  const [subTab, setSubTab] = useState<'parts' | 'maintenance'>('parts');
  const [search, setSearch] = useState('');
  const [system, setSystem] = useState('all');
  const [criticality, setCriticality] = useState('all');
  const [frequency, setFrequency] = useState('all');
  const [engineer, setEngineer] = useState('all');
  const [viewMode, setViewMode] = useState<'list' | 'board' | 'calendar'>('list');
  const debouncedSearch = useDebounce(search, 250);

  const { data: parts = [] } = useQuery({
    queryKey: ['parts', system, criticality, debouncedSearch],
    queryFn: async () =>
      (
        await api.get('/parts', {
          params: {
            system: system !== 'all' ? system : undefined,
            criticality: criticality !== 'all' ? criticality : undefined,
            search: debouncedSearch || undefined,
          },
        })
      ).data,
    enabled: subTab === 'parts',
  });

  const { data: jobs = [] } = useQuery({
    queryKey: ['maintenance', frequency, engineer],
    queryFn: async () =>
      (
        await api.get('/maintenance', {
          params: {
            frequency: frequency !== 'all' ? frequency : undefined,
            engineer: engineer !== 'all' ? engineer : undefined,
          },
        })
      ).data,
    enabled: subTab === 'maintenance',
  });

  const exportPartsCsv = async () => {
    const res = await fetch(`${API_BASE_URL}/parts/export.csv`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'marine_spare_parts.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const updateJob = async (id: number, status: string) => {
    await api.patch(`/maintenance/${id}`, { status });
    await qc.invalidateQueries({ queryKey: ['maintenance'] });
    await qc.invalidateQueries({ queryKey: ['metrics'] });
  };

  const autoBalance = async () => {
    await api.post('/maintenance/auto-balance');
    await qc.invalidateQueries({ queryKey: ['maintenance'] });
  };

  const workloadCounts = ['Priya', 'Rahul', 'Anita'].map((eng) => ({
    name: eng,
    open: jobs.filter((j: any) => j.assigned_engineer === eng && j.status !== 'Completed').length,
  }));

  return (
    <div className="space-y-4">
      <div className="af-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            onClick={() => setSubTab('parts')}
            className={`cosmos-input text-xs font-semibold cursor-pointer ${
              subTab === 'parts' ? 'border-[var(--brand)] text-[var(--brand)]' : ''
            }`}
          >
            Extracted Spare Parts
          </button>
          <button
            onClick={() => setSubTab('maintenance')}
            className={`cosmos-input text-xs font-semibold cursor-pointer ${
              subTab === 'maintenance' ? 'border-[var(--brand)] text-[var(--brand)]' : ''
            }`}
          >
            Preventive Maintenance & Tickets
          </button>
        </div>

        {subTab === 'parts' && (
          <button onClick={exportPartsCsv} className="cosmos-input text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Export Parts CSV
          </button>
        )}
      </div>

      {subTab === 'parts' && (
        <div className="af-card p-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search P/N or part name…"
              className="cosmos-input text-xs w-52"
            />
            <select value={system} onChange={(e) => setSystem(e.target.value)} className="cosmos-input text-xs">
              <option value="all">All systems</option>
              <option value="EQUIPMENT/MACHINERY/CARGO PUMP">Cargo Pump</option>
              <option value="EQUIPMENT/HULL PIPING/BALLAST WATER TREATMENT">Ballast Water Treatment</option>
              <option value="EQUIPMENT/MAIN ENGINE">Main Engine</option>
              <option value="EQUIPMENT/AUX BOILER">Aux Boiler</option>
              <option value="EQUIPMENT/INERT GAS SYSTEM">Inert Gas System</option>
            </select>
            <select value={criticality} onChange={(e) => setCriticality(e.target.value)} className="cosmos-input text-xs">
              <option value="all">All criticalities</option>
              <option value="CRITICAL">CRITICAL</option>
              <option value="HIGH">HIGH</option>
              <option value="STANDARD">STANDARD</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-[var(--mut)] border-b border-[var(--bd)]">
                  <th className="py-2 pr-3">Part Number</th>
                  <th className="py-2 pr-3">Part Name</th>
                  <th className="py-2 pr-3">Vessel</th>
                  <th className="py-2 pr-3">System</th>
                  <th className="py-2 pr-3">Qty</th>
                  <th className="py-2 pr-3">Criticality</th>
                  <th className="py-2 pr-3">Page</th>
                  <th className="py-2">Confidence</th>
                </tr>
              </thead>
              <tbody>
                {parts.map((p: any) => (
                  <tr key={p.id} className="border-b border-[var(--bd)]/50">
                    <td className="py-2.5 pr-3 font-mono font-bold text-[var(--brand)]">{p.part_number}</td>
                    <td className="py-2.5 pr-3">{p.part_name}</td>
                    <td className="py-2.5 pr-3 text-[var(--mut)]">{p.vessel_name}</td>
                    <td className="py-2.5 pr-3 text-[11px]">{p.equipment_system}</td>
                    <td className="py-2.5 pr-3 font-mono">{p.quantity_required}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          p.criticality === 'CRITICAL'
                            ? 'bg-[var(--bad)]/15 text-[var(--bad)]'
                            : p.criticality === 'HIGH'
                            ? 'bg-[var(--warn)]/15 text-[var(--warn)]'
                            : 'bg-[var(--ok)]/15 text-[var(--ok)]'
                        }`}
                      >
                        {p.criticality}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 font-mono">p.{p.manual_page}</td>
                    <td className="py-2.5 font-mono">{(p.confidence * 100).toFixed(0)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'maintenance' && (
        <div className="af-card p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-center">
            {workloadCounts.map((w) => (
              <div key={w.name} className="p-3 rounded-xl bg-[var(--card2)] border border-[var(--bd)] flex items-center justify-between">
                <span className="text-xs font-semibold">{w.name}</span>
                <span className="text-sm font-bold font-mono text-[var(--brand)]">{w.open} open</span>
              </div>
            ))}
            <button onClick={autoBalance} className="af-btn-pri py-2.5 px-3 text-xs flex items-center justify-center gap-1.5">
              <Scale className="w-3.5 h-3.5" /> Auto-Balance Workload
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <select value={frequency} onChange={(e) => setFrequency(e.target.value)} className="cosmos-input text-xs">
              <option value="all">All frequencies</option>
              <option value="Daily">Daily</option>
              <option value="Weekly">Weekly</option>
              <option value="Monthly">Monthly</option>
              <option value="Quarterly">Quarterly</option>
              <option value="Annual">Annual</option>
              <option value="500 Hrs">500 Hrs</option>
              <option value="4000 Hrs">4000 Hrs</option>
            </select>
            <select value={engineer} onChange={(e) => setEngineer(e.target.value)} className="cosmos-input text-xs">
              <option value="all">All engineers</option>
              <option value="Priya">Priya</option>
              <option value="Rahul">Rahul</option>
              <option value="Anita">Anita</option>
            </select>
            <div className="inline-flex rounded-lg border border-[var(--bd)] overflow-hidden ml-auto">
              {(['list', 'board', 'calendar'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setViewMode(m)}
                  className={`px-3 py-1.5 text-xs font-semibold capitalize cursor-pointer ${
                    viewMode === m ? 'bg-[var(--brand)]/20 text-[var(--brand)]' : 'text-[var(--mut)]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {viewMode === 'board' ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {(['Scheduled', 'Ticket Dispatched', 'Completed'] as const).map((col) => {
                const colJobs = jobs.filter((j: any) => j.status === col);
                return (
                  <div key={col} className="rounded-xl border border-[var(--bd)] bg-[var(--card2)] p-3 space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>{col}</span>
                      <span className="font-mono text-[var(--brand)]">{colJobs.length}</span>
                    </div>
                    {colJobs.map((j: any) => (
                      <div key={j.id} className="af-card p-3 space-y-1.5 text-xs">
                        <div className="font-mono font-bold text-[var(--brand)]">{j.job_code}</div>
                        <div className="font-semibold text-[var(--tx)]">{j.job_title}</div>
                        <div className="text-[11px] text-[var(--mut)]">{j.vessel_name} · {j.assigned_engineer} · {j.frequency}</div>
                        {j.status !== 'Completed' && (
                          <button
                            onClick={() => updateJob(j.id, 'Completed')}
                            className="cosmos-input text-[11px] text-[var(--ok)] w-full mt-1 cursor-pointer"
                          >
                            Mark Complete
                          </button>
                        )}
                      </div>
                    ))}
                    {colJobs.length === 0 && <div className="text-[11px] text-[var(--mut)]">No jobs</div>}
                  </div>
                );
              })}
            </div>
          ) : viewMode === 'calendar' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {['Daily', 'Weekly', 'Monthly', 'Quarterly', 'Annual', '500 Hrs', '4000 Hrs'].map((freq) => {
                const fJobs = jobs.filter((j: any) => j.frequency === freq);
                if (fJobs.length === 0) return null;
                return (
                  <div key={freq} className="rounded-xl border border-[var(--bd)] bg-[var(--card2)] p-3 space-y-2">
                    <div className="text-xs font-bold text-[var(--brand)]">{freq} ({fJobs.length})</div>
                    {fJobs.map((j: any) => (
                      <div key={j.id} className="af-card p-2.5 text-xs">
                        <div className="font-semibold">{j.job_title}</div>
                        <div className="text-[11px] text-[var(--mut)]">{j.assigned_engineer} · {j.status}</div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-[var(--mut)] border-b border-[var(--bd)]">
                  <th className="py-2 pr-3">Job Code</th>
                  <th className="py-2 pr-3">Title</th>
                  <th className="py-2 pr-3">Vessel</th>
                  <th className="py-2 pr-3">Frequency</th>
                  <th className="py-2 pr-3">Engineer</th>
                  <th className="py-2 pr-3">Ticket</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((j: any) => (
                  <tr key={j.id} className="border-b border-[var(--bd)]/50">
                    <td className="py-2.5 pr-3 font-mono font-bold">{j.job_code}</td>
                    <td className="py-2.5 pr-3">{j.job_title}</td>
                    <td className="py-2.5 pr-3 text-[var(--mut)]">{j.vessel_name}</td>
                    <td className="py-2.5 pr-3 font-mono">{j.frequency}</td>
                    <td className="py-2.5 pr-3">{j.assigned_engineer}</td>
                    <td className="py-2.5 pr-3 font-mono text-[var(--brand)]">{j.ticket_id}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          j.status === 'Completed'
                            ? 'bg-[var(--ok)]/15 text-[var(--ok)]'
                            : 'bg-[var(--brand)]/15 text-[var(--brand)]'
                        }`}
                      >
                        {j.status}
                      </span>
                    </td>
                    <td className="py-2.5 text-right space-x-1.5">
                      {j.status === 'Scheduled' && (
                        <button
                          onClick={() => updateJob(j.id, 'Ticket Dispatched')}
                          className="cosmos-input text-[11px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Send className="w-3 h-3" /> Dispatch Ticket
                        </button>
                      )}
                      {j.status !== 'Completed' && (
                        <button
                          onClick={() => updateJob(j.id, 'Completed')}
                          className="cosmos-input text-[11px] text-[var(--ok)] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3 h-3" /> Mark Complete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </div>
      )}
    </div>
  );
}
