import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Plug } from 'lucide-react';
import { api } from '../lib/api';
import { IntegrationStatusCard } from '../components/IntegrationStatusCard';
import { StatusBadge } from '../components/StatusBadge';

export function SettingsPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'connection' | 'models' | 'integrations' | 'diagnostics'>('connection');
  const [form, setForm] = useState<any>({});
  const [statusMsg, setStatusMsg] = useState('');

  const { data: settings } = useQuery({
    queryKey: ['settings'],
    queryFn: async () => (await api.get('/settings')).data,
  });

  const { data: models = [] } = useQuery({
    queryKey: ['models'],
    queryFn: async () => (await api.get('/settings/models')).data,
    enabled: tab === 'models',
  });

  const { data: diagnostics } = useQuery({
    queryKey: ['diagnostics'],
    queryFn: async () => (await api.get('/diagnostics')).data,
    enabled: tab === 'diagnostics',
  });

  const { data: activityLogs = [] } = useQuery({
    queryKey: ['settings-activity'],
    queryFn: async () => (await api.get('/activity')).data,
    enabled: tab === 'diagnostics',
  });

  const { data: integrationsData } = useQuery({
    queryKey: ['integrations'],
    queryFn: async () => (await api.get('/integrations')).data,
    enabled: tab === 'integrations',
  });

  const toggleIntegration = async (key: string, nextEnabled: boolean) => {
    await api.patch(`/integrations/${key}`, { enabled: nextEnabled });
    await qc.invalidateQueries({ queryKey: ['integrations'] });
  };

  useEffect(() => {
    if (settings) {
      setForm({
        orchestrator_mode: settings.orchestrator_mode || 'native_render',
        ticketing_target: settings.ticketing_target || 'Built-in Marine Desk',
        n8n_base_url: settings.n8n_base_url || '',
        n8n_api_key: settings.n8n_api_key_masked || '',
        n8n_webhook_url: settings.n8n_webhook_url || '',
        n8n_webhook_secret: settings.n8n_webhook_secret_masked || '',
        timezone: settings.timezone || 'UTC',
        currency: settings.currency || 'USD',
        usd_to_inr_rate: settings.usd_to_inr_rate || 84.5,
        daily_budget_usd: settings.daily_budget_usd || 5,
        monthly_budget_usd: settings.monthly_budget_usd || 50,
      });
    }
  }, [settings]);

  const handleSave = async () => {
    setStatusMsg('');
    await api.patch('/settings', form);
    setStatusMsg('Settings saved.');
    await qc.invalidateQueries({ queryKey: ['settings'] });
  };

  const handleTest = async () => {
    setStatusMsg('Testing n8n connection…');
    const res = (await api.post('/settings/test-connection')).data;
    if (res.connected || res.reachable) {
      setStatusMsg(
        res.mode === 'webhook_only'
          ? `✔ Webhook reachable (HTTP ${res.webhookStatus ?? 200}) — Webhook Mode active!`
          : '✔ n8n REST API connected!'
      );
    } else {
      setStatusMsg(`✖ Failed: ${res.message}`);
    }
  };

  const downloadBundle = () => {
    const blob = new Blob([JSON.stringify(diagnostics ?? {}, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'agenticfoundry-diagnostics.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(['connection', 'models', 'integrations', 'diagnostics'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`cosmos-input text-xs font-semibold cursor-pointer ${tab === t ? 'border-[var(--brand)] text-[var(--brand)]' : ''}`}
          >
            {t === 'connection'
              ? 'n8n & General'
              : t === 'models'
              ? 'Model Pricing & Budgets'
              : t === 'integrations'
              ? 'Integrations & OCR'
              : 'System Diagnostics'}
          </button>
        ))}
      </div>

      {tab === 'connection' && (
        <div className="af-card p-5 space-y-3 max-w-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-[var(--mut)]">Orchestrator Mode</label>
              <select value={form.orchestrator_mode || 'native_render'} onChange={(e) => setForm({ ...form, orchestrator_mode: e.target.value })} className="cosmos-input w-full text-xs mt-1">
                <option value="native_render">Native Render (PP-OCR + 6-Agent Engine)</option>
                <option value="hybrid">Hybrid Mode (Native Render + Optional n8n)</option>
                <option value="n8n_later">External n8n Cloud</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-[var(--mut)]">Default Ticketing Target</label>
              <select value={form.ticketing_target || 'Built-in Marine Desk'} onChange={(e) => setForm({ ...form, ticketing_target: e.target.value })} className="cosmos-input w-full text-xs mt-1">
                <option value="Built-in Marine Desk">Built-in Marine Desk</option>
                <option value="ServiceNow">ServiceNow</option>
                <option value="Jira SM">Jira SM</option>
                <option value="Freshdesk">Freshdesk</option>
                <option value="Zoho">Zoho</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-[var(--mut)]">n8n Cloud URL</label>
              <input value={form.n8n_base_url || ''} onChange={(e) => setForm({ ...form, n8n_base_url: e.target.value })} className="cosmos-input w-full text-xs mt-1" />
            </div>
            <div>
              <label className="text-xs text-[var(--mut)]">n8n REST API Key (Optional — Paid Cloud / Self-Hosted only)</label>
              <input type="password" value={form.n8n_api_key || ''} onChange={(e) => setForm({ ...form, n8n_api_key: e.target.value })} placeholder="Leave blank on n8n Cloud Free Trial" className="cosmos-input w-full text-xs mt-1" />
              <p className="text-[11px] text-[var(--mut)] mt-1">
                n8n Cloud Free Trial uses Webhook Telemetry automatically.
              </p>
            </div>
            <div>
              <label className="text-xs text-[var(--mut)]">Webhook URL</label>
              <input value={form.n8n_webhook_url || ''} onChange={(e) => setForm({ ...form, n8n_webhook_url: e.target.value })} className="cosmos-input w-full text-xs mt-1" />
            </div>
            <div>
              <label className="text-xs text-[var(--mut)]">Webhook Secret</label>
              <input type="password" value={form.n8n_webhook_secret || ''} onChange={(e) => setForm({ ...form, n8n_webhook_secret: e.target.value })} className="cosmos-input w-full text-xs mt-1" />
            </div>
            <div>
              <label className="text-xs text-[var(--mut)]">Currency</label>
              <select value={form.currency || 'USD'} onChange={(e) => setForm({ ...form, currency: e.target.value })} className="cosmos-input w-full text-xs mt-1">
                <option value="USD">USD ($)</option>
                <option value="INR">INR (₹)</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-[var(--mut)]">Timezone</label>
              <input value={form.timezone || 'UTC'} onChange={(e) => setForm({ ...form, timezone: e.target.value })} className="cosmos-input w-full text-xs mt-1" />
            </div>
          </div>

          {statusMsg && <div className="text-xs text-[var(--brand)]">{statusMsg}</div>}

          <div className="flex flex-wrap gap-2 pt-2">
            <button onClick={handleSave} className="af-btn-pri px-4 py-2 text-xs">Save</button>
            <button onClick={handleTest} className="cosmos-input text-xs font-semibold cursor-pointer">Test n8n connection</button>
          </div>
        </div>
      )}

      {tab === 'models' && (
        <div className="af-card p-5 space-y-3">
          <h3 className="text-xs font-semibold text-[var(--mut)]">Configured Model Pricing ($ per 1M tokens)</h3>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-[var(--mut)] border-b border-[var(--bd)]">
                <th className="py-2 pr-3">Model</th>
                <th className="py-2 pr-3">Prompt $/1M</th>
                <th className="py-2 pr-3">Completion $/1M</th>
                <th className="py-2">Default</th>
              </tr>
            </thead>
            <tbody>
              {models.map((m: any) => (
                <tr key={m.id} className="border-b border-[var(--bd)]/50">
                  <td className="py-2 pr-3 font-mono">{m.model_name}</td>
                  <td className="py-2 pr-3">${m.prompt_price_per_1m}</td>
                  <td className="py-2 pr-3">${m.completion_price_per_1m}</td>
                  <td className="py-2">{m.is_default ? '✔' : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'integrations' && (
        <div className="space-y-4">
          <div className="af-card p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[var(--tx)]">
              <Plug className="w-4 h-4 text-[var(--brand)]" />
              <span>OCR Provider Registry</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {(integrationsData?.ocrProviders || []).map((p: any) => (
                <div key={p.id || p.name} className="rounded-xl border border-[var(--bd)] bg-[var(--card2)] p-3.5 flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-[var(--tx)]">{p.id || p.name}</div>
                    <div className="text-[11px] font-mono text-[var(--mut)] mt-0.5">{p.modelVersion || p.model_version}</div>
                    <div className="text-[11px] text-[var(--mut)] mt-1">{p.statusMessage || p.reason}</div>
                  </div>
                  <StatusBadge status={p.available ? 'active' : 'standby'} label={p.available ? 'Available' : 'Standby'} />
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(integrationsData?.items || []).map((item: any) => (
              <IntegrationStatusCard key={item.key} item={item} onToggle={toggleIntegration} />
            ))}
          </div>
        </div>
      )}

      {tab === 'diagnostics' && (
        <div className="space-y-4">
          <div className="af-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[var(--mut)]">Live System Diagnostics</h3>
              <button onClick={downloadBundle} className="cosmos-input text-xs flex items-center gap-1.5 cursor-pointer">
                <Download className="w-3.5 h-3.5" /> Download Diagnostic Report (.json)
              </button>
            </div>
            <pre className="font-mono text-xs bg-[var(--card2)] p-3 rounded-lg overflow-x-auto">
              {JSON.stringify(diagnostics ?? {}, null, 2)}
            </pre>
          </div>

          <div className="af-card p-5 space-y-3">
            <h3 className="text-xs font-semibold text-[var(--mut)]">Recent Activity Log (7-day auto-retention)</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-[var(--mut)] border-b border-[var(--bd)]">
                    <th className="py-2 pr-3">When</th>
                    <th className="py-2 pr-3">Event</th>
                    <th className="py-2">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {activityLogs.slice(0, 15).map((l: any) => (
                    <tr key={l.id} className="border-b border-[var(--bd)]/50">
                      <td className="py-2 pr-3 text-[var(--mut)] tabular-nums">{new Date(l.created_at).toLocaleString()}</td>
                      <td className="py-2 pr-3 font-mono">{l.event_type}</td>
                      <td className="py-2">{l.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
