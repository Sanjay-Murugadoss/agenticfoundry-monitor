import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Play, Save, Trash2 } from 'lucide-react';
import { api } from '../lib/api';

export function RunWorkflowPage() {
  const qc = useQueryClient();
  const [workflowId, setWorkflowId] = useState('');
  const [mode, setMode] = useState<'direct' | 'ticket' | 'custom'>('ticket');
  const [customerName, setCustomerName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState('General');
  const [customJson, setCustomJson] = useState('{\n  "test": true\n}');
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
    if (mode === 'direct') return { test: true };
    if (mode === 'ticket') return { customerName, email, subject, message, category };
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
        mode,
        payload,
      });
      setResult({
        elapsedSec: ((performance.now() - t0) / 1000).toFixed(2),
        executionId: res.data.executionId,
        output: res.data.output,
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['metrics'] }),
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
      mode,
      payload,
    });
    setPresetName('');
    await qc.invalidateQueries({ queryKey: ['presets'] });
  };

  const loadPreset = (p: any) => {
    setMode(p.mode === 'custom' ? 'custom' : p.mode === 'direct' ? 'direct' : 'ticket');
    if (p.mode === 'ticket' && p.payload) {
      setCustomerName(p.payload.customerName || '');
      setEmail(p.payload.email || '');
      setSubject(p.payload.subject || '');
      setMessage(p.payload.message || '');
      setCategory(p.payload.category || 'General');
    } else if (p.mode === 'custom') {
      setCustomJson(JSON.stringify(p.payload || {}, null, 2));
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className="af-card p-5 space-y-4">
        <h2 className="text-base font-bold">Run Workflow Studio</h2>

        <select value={workflowId} onChange={(e) => setWorkflowId(e.target.value)} className="cosmos-input w-full text-xs">
          <option value="">Default configured webhook</option>
          {workflows.map((w: any) => (
            <option key={w.id} value={w.id}>{w.name}</option>
          ))}
        </select>

        {presets.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {presets.map((p: any) => (
              <div key={p.id} className="inline-flex items-center gap-1 cosmos-input text-[11px] py-1">
                <button onClick={() => loadPreset(p)} className="font-semibold hover:text-[var(--brand)]">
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

        <div className="flex gap-2">
          {(['ticket', 'direct', 'custom'] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`cosmos-input text-xs font-semibold cursor-pointer ${
                mode === m ? 'border-[var(--brand)] text-[var(--brand)]' : ''
              }`}
            >
              {m === 'ticket' ? 'Support Ticket' : m === 'direct' ? 'No input / Direct' : 'Custom JSON'}
            </button>
          ))}
        </div>

        {mode === 'ticket' && (
          <div className="space-y-2.5">
            <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Customer Name" className="cosmos-input w-full text-xs" />
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="cosmos-input w-full text-xs" />
            <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Subject" className="cosmos-input w-full text-xs" />
            <textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Message" rows={3} className="cosmos-input w-full text-xs" />
            <select value={category} onChange={(e) => setCategory(e.target.value)} className="cosmos-input w-full text-xs">
              <option value="General">General</option>
              <option value="Billing">Billing</option>
              <option value="Technical">Technical</option>
              <option value="Sales">Sales</option>
            </select>
          </div>
        )}

        {mode === 'direct' && (
          <div className="text-xs text-[var(--mut)] p-3 rounded-lg bg-[var(--bg)] border border-[var(--bd)]">
            Sends a direct trigger payload (<code>{`{ "test": true }`}</code>) to the configured webhook.
          </div>
        )}

        {mode === 'custom' && (
          <textarea
            value={customJson}
            onChange={(e) => setCustomJson(e.target.value)}
            rows={7}
            className="cosmos-input w-full font-mono text-xs"
          />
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
                  Inspect Execution #{result.executionId} ›
                </Link>
              )}
            </div>
            <pre className="font-mono text-xs bg-[var(--bg)] p-3 rounded-lg overflow-x-auto">
              {JSON.stringify(result.output, null, 2)}
            </pre>
          </>
        )}
      </div>
    </div>
  );
}
