import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Play, Save, Trash2 } from 'lucide-react';
import { api } from '../lib/api';

const SHIP_MANUAL_DEMO = {
  requestId: 'ship-manual-001',
  customerName: 'Chief Engineer',
  email: 'chief.eng@agenticfoundry.org',
  subject: 'Main Engine Turbocharger Overhaul Spec',
  message: 'Extract parts and maintenance intervals for vessel MV Horizon.',
  category: 'technical',
  vesselName: 'MV Horizon',
  manualSection: 'Section 4.2 - Turbocharger Maintenance',
  equipmentCode: 'ME-TC-904',
  documentText: 'Inspect turbine blades every 2,000 running hours; replace oil seal ring P/N 4481-B.',
};

const SCENARIOS = [
  {
    label: 'Duplicate Billing Charge',
    customerName: 'Sanjay Murugadoss',
    email: 'sanjay@example.com',
    subject: 'Duplicate payment charged twice',
    message: 'My payment failed twice and I was charged twice on my card. Urgent!',
    category: 'billing',
  },
  {
    label: 'Engine Sensor API 500',
    customerName: 'Fleet Ops',
    email: 'ops@agenticfoundry.org',
    subject: 'API timeout error 500 on telemetry',
    message: 'Production sensor ingestion API is returning 500 timeout errors.',
    category: 'technical',
  },
  {
    label: 'Account Lockout',
    customerName: 'Marine Officer',
    email: 'officer@agenticfoundry.org',
    subject: 'Locked out of portal',
    message: 'Unable to reset MFA token for vessel dashboard.',
    category: 'account',
  },
];

export function RunWorkflowPage() {
  const qc = useQueryClient();
  const [workflowId, setWorkflowId] = useState('');
  const [mode, setMode] = useState<'ticket' | 'manual' | 'custom'>('ticket');
  const [customerName, setCustomerName] = useState('Sanjay Murugadoss');
  const [email, setEmail] = useState('sanjay@example.com');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState('general');
  const [manualJson, setManualJson] = useState(JSON.stringify(SHIP_MANUAL_DEMO, null, 2));
  const [customJson, setCustomJson] = useState('{\n  "test": true,\n  "requestId": "custom-001"\n}');
  const [presetName, setPresetName] = useState('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState('');

  const { data: workflows = [] } = useQuery({
    queryKey: ['workflows'],
    queryFn: async () => (await api.get('/workflows')).data,
  });

  const { data: presets = [] } = useQuery({
    queryKey: ['presets', workflowId],
    queryFn: async () => (await api.get('/presets', { params: { workflowId: workflowId || undefined } })).data,
  });

  const buildPayload = () => {
    if (mode === 'ticket') return { customerName, email, subject, message, category };
    if (mode === 'manual') return JSON.parse(manualJson);
    return JSON.parse(customJson);
  };

  const handleRun = async () => {
    setError('');
    setResult(null);
    let payload: any;
    try {
      payload = buildPayload();
    } catch {
      setError('Invalid JSON payload.');
      return;
    }

    setRunning(true);
    const t0 = performance.now();
    try {
      const res = await api.post('/workflows/run', {
        workflow_id: workflowId || undefined,
        mode: mode === 'ticket' ? 'ticket' : 'json',
        payload,
      });
      setResult({
        elapsedSec: ((performance.now() - t0) / 1000).toFixed(2),
        executionId: res.data.executionId,
        output: res.data.output,
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['metrics'] }),
        qc.invalidateQueries({ queryKey: ['metrics-badge'] }),
        qc.invalidateQueries({ queryKey: ['executions'] }),
        qc.invalidateQueries({ queryKey: ['alerts'] }),
        qc.invalidateQueries({ queryKey: ['health'] }),
      ]);
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Workflow run failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleSavePreset = async () => {
    if (!presetName.trim()) return;
    let payload: any;
    try {
      payload = buildPayload();
    } catch {
      setError('Invalid JSON payload.');
      return;
    }
    await api.post('/presets', {
      workflow_id: workflowId || undefined,
      name: presetName.trim(),
      mode: mode === 'ticket' ? 'ticket' : 'json',
      payload,
    });
    setPresetName('');
    await qc.invalidateQueries({ queryKey: ['presets'] });
  };

  const formatEditorJson = () => {
    try {
      if (mode === 'manual') setManualJson(JSON.stringify(JSON.parse(manualJson), null, 2));
      if (mode === 'custom') setCustomJson(JSON.stringify(JSON.parse(customJson), null, 2));
      setError('');
    } catch {
      setError('Cannot format: invalid JSON syntax.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className="af-card p-5 space-y-4">
        <h2 className="text-base font-bold">Run Workflow Studio</h2>

        <select value={workflowId} onChange={(e) => setWorkflowId(e.target.value)} className="cosmos-input w-full text-xs">
          <option value="">AgenticFoundry - Smart Support & Automation (Default)</option>
          {workflows.map((w: any) => (
            <option key={w.id} value={w.id}>{w.name}</option>
          ))}
        </select>

        {presets.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {presets.map((p: any) => (
              <div key={p.id} className="inline-flex items-center gap-1 cosmos-input text-[11px] py-1">
                <button
                  onClick={() => {
                    if (p.mode === 'ticket' && p.payload) {
                      setMode('ticket');
                      setCustomerName(p.payload.customerName || '');
                      setEmail(p.payload.email || '');
                      setSubject(p.payload.subject || '');
                      setMessage(p.payload.message || '');
                      setCategory(p.payload.category || 'general');
                    } else {
                      setMode('custom');
                      setCustomJson(JSON.stringify(p.payload || {}, null, 2));
                    }
                  }}
                  className="font-semibold hover:text-[var(--brand)]"
                >
                  {p.name}
                </button>
                <button
                  onClick={async () => {
                    await api.delete(`/presets/${p.id}`);
                    await qc.invalidateQueries({ queryKey: ['presets'] });
                  }}
                  className="text-[var(--mut)] hover:text-[var(--bad)]"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          {([
            ['ticket', 'Support Ticket / Maintenance'],
            ['manual', 'Ship Manual Demo'],
            ['custom', 'Custom JSON'],
          ] as const).map(([m, label]) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`cosmos-input text-xs font-semibold cursor-pointer ${
                mode === m ? 'border-[var(--brand)] text-[var(--brand)]' : ''
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === 'ticket' && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              {SCENARIOS.map((sc) => (
                <button
                  key={sc.label}
                  type="button"
                  onClick={() => {
                    setCustomerName(sc.customerName);
                    setEmail(sc.email);
                    setSubject(sc.subject);
                    setMessage(sc.message);
                    setCategory(sc.category);
                  }}
                  className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--card2)] border border-[var(--bd)] hover:border-[var(--brand)] cursor-pointer"
                >
                  {sc.label}
                </button>
              ))}
            </div>
            <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Customer / Engineer Name" className="cosmos-input w-full text-xs" />
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="cosmos-input w-full text-xs" />
            <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" className="cosmos-input w-full text-xs" />
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Message / Equipment Details" rows={3} className="cosmos-input w-full text-xs" />
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="cosmos-input w-full text-xs">
              <option value="general">General</option>
              <option value="billing">Billing</option>
              <option value="technical">Technical</option>
              <option value="account">Account</option>
            </select>
          </div>
        )}

        {(mode === 'manual' || mode === 'custom') && (
          <div className="space-y-2">
            <div className="flex justify-end">
              <button type="button" onClick={formatEditorJson} className="text-[11px] text-[var(--brand)] font-semibold cursor-pointer">
                Format JSON
              </button>
            </div>
            <textarea
              value={mode === 'manual' ? manualJson : customJson}
              onChange={(e) => (mode === 'manual' ? setManualJson(e.target.value) : setCustomJson(e.target.value))}
              rows={9}
              className="cosmos-input w-full font-mono text-xs"
            />
          </div>
        )}

        <div className="flex gap-2">
          <input
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder="Preset name…"
            className="cosmos-input text-xs flex-1"
          />
          <button onClick={handleSavePreset} className="cosmos-input text-xs flex items-center gap-1 cursor-pointer">
            <Save className="w-3.5 h-3.5" /> Save preset
          </button>
        </div>

        {error && <div className="text-xs text-[var(--bad)]">{error}</div>}

        <button onClick={handleRun} disabled={running} className="af-btn-pri w-full py-2.5 text-xs flex items-center justify-center gap-2">
          <Play className="w-3.5 h-3.5" />
          {running ? '⏳ Running…' : '▶ Run now'}
        </button>
      </div>

      <div className="af-card p-5 space-y-3">
        <h3 className="text-xs font-semibold text-[var(--mut)]">Live Output</h3>
        {!result ? (
          <div className="text-xs text-[var(--mut)] py-12 text-center">
            Run a workflow to inspect the live response here.
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-[var(--ok)]">✔ Done in {result.elapsedSec}s</div>
              {result.executionId && (
                <Link
                  to={`/executions/${result.executionId}`}
                  className="text-xs font-semibold text-[var(--brand)] no-underline"
                >
                  View result #{result.executionId} ›
                </Link>
              )}
            </div>
            <pre className="font-mono text-xs bg-[var(--card2)] p-3 rounded-lg overflow-x-auto">
              {JSON.stringify(result.output, null, 2)}
            </pre>
          </>
        )}
      </div>
    </div>
  );
}
