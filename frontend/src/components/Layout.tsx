import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Bell, Command, Download, Menu, RefreshCw, X } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, API_BASE_URL } from '../lib/api';
import { useSseTelemetry } from '../lib/sse';
import { AlertsDrawer } from './AlertsDrawer';
import { CommandPalette } from './CommandPalette';

export function Layout() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [syncing, setSyncing] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('af_theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  useSseTelemetry(true);

  const { data: health, isFetching: healthFetching } = useQuery({
    queryKey: ['health'],
    queryFn: async () => (await api.get('/health')).data,
    refetchInterval: 60000,
  });

  const { data: metrics } = useQuery({
    queryKey: ['metrics-badge'],
    queryFn: async () => (await api.get('/dashboard/metrics', { params: { range: '7d' } })).data,
    refetchInterval: 60000,
  });

  const { data: alerts = [] } = useQuery({
    queryKey: ['alerts'],
    queryFn: async () => (await api.get('/alerts')).data,
    refetchInterval: 60000,
  });

  const n8nOnline = Boolean(health?.n8n?.connected || health?.n8n?.reachable || health?.n8nConnected);
  const isWebhookMode = (health?.mode || health?.n8n?.mode) === 'webhook_only';
  const openAlerts = alerts.filter((a: any) => a.status === 'open').length;
  const reviewCount = Number(metrics?.reviewQueueCount || 0);

  useEffect(() => {
    if (theme === 'light') {
      document.documentElement.setAttribute('data-theme', 'light');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    localStorage.setItem('af_theme', theme);
  }, [theme]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleSync = async () => {
    setSyncing(true);
    try {
      await api.post('/sync');
      await qc.invalidateQueries();
    } finally {
      setSyncing(false);
    }
  };

  const handleExportCsv = async () => {
    const res = await fetch(`${API_BASE_URL}/executions/export.csv`);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'executions.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const navLinks = [
    { to: '/', label: 'Dashboard', end: true },
    { to: '/executions', label: 'Executions' },
    { to: '/run', label: 'Run' },
    { to: '/review', label: 'Fallout Review', badge: reviewCount },
    { to: '/pipeline', label: 'Agentic Pipeline' },
    { to: '/settings', label: 'Settings' },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <header className="cosmos-header">
        <div className="cosmos-container py-2 flex items-center justify-between gap-2 h-full">
          <div className="flex items-center gap-3">
            <NavLink to="/" className="font-bold text-base tracking-tight flex items-center gap-1.5 no-underline">
              <span className="af-gt text-base">⬡ AgenticFoundry</span>
              <span className="hidden lg:inline text-[11px] font-semibold opacity-70">Monitor</span>
            </NavLink>
            <span
              className="hidden sm:inline-flex items-center gap-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-full border border-[var(--bd)]"
              title={n8nOnline ? (isWebhookMode ? 'LIVE · WEBHOOK TELEMETRY' : 'Connected') : 'Waking or Offline'}
            >
              <span
                className="af-live"
                style={{ backgroundColor: n8nOnline ? 'var(--ok)' : healthFetching ? 'var(--warn)' : 'var(--bad)' }}
              />
              <span>
                {n8nOnline
                  ? isWebhookMode
                    ? 'LIVE · WEBHOOK TELEMETRY'
                    : 'LIVE · N8N'
                  : healthFetching
                  ? 'WAKING SERVER…'
                  : 'OFFLINE'}
              </span>
            </span>

            <nav className="hidden md:flex items-center gap-0.5 ml-2">
              {navLinks.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                      isActive
                        ? 'bg-[var(--brand)]/15 text-[var(--brand)]'
                        : 'text-[var(--mut)] hover:text-[var(--tx)]'
                    }`
                  }
                >
                  <span>{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="bg-[var(--warn)]/20 text-[var(--warn)] text-[10px] font-bold px-1.5 py-0.2 rounded-full">
                      {item.badge}
                    </span>
                  )}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setCmdOpen(true)}
              className="cosmos-input hidden sm:flex items-center gap-1 text-[11px] text-[var(--mut)] cursor-pointer hover:border-[var(--brand)]"
              title="Command Palette (Ctrl+K)"
            >
              <Command className="w-3 h-3" />
              <span>K</span>
            </button>

            <button
              onClick={handleExportCsv}
              className="cosmos-input hidden lg:flex items-center gap-1 text-xs font-semibold cursor-pointer hover:border-[var(--brand)]"
              title="Export CSV"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>

            <button
              onClick={() => setAlertsOpen(true)}
              className="cosmos-input relative p-1.5 cursor-pointer hover:border-[var(--brand)]"
              title="Alerts"
            >
              <Bell className="w-3.5 h-3.5" />
              {openAlerts > 0 && (
                <span className="absolute -top-1 -right-1 bg-[var(--bad)] text-white text-[9px] font-bold rounded-full w-4 h-4 flex items-center justify-center">
                  {openAlerts}
                </span>
              )}
            </button>

            <button
              onClick={handleSync}
              disabled={syncing}
              className="cosmos-input flex items-center gap-1 text-xs font-semibold cursor-pointer hover:border-[var(--brand)]"
              title="Sync"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span className="hidden xl:inline">{syncing ? 'Syncing…' : 'Sync'}</span>
            </button>

            <button
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              className="cosmos-input text-xs cursor-pointer"
              title="Toggle Maritime Light / Oceanic Dark theme"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? '☀️' : '🌙'}
            </button>

            <button
              className="md:hidden cosmos-input p-1.5"
              onClick={() => setMobileOpen((o) => !o)}
              aria-label="Toggle menu"
            >
              {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <nav className="md:hidden cosmos-container pt-0 pb-3 flex flex-wrap gap-1.5 bg-[var(--card)] border-b border-[var(--bd)]">
            {navLinks.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `px-3 py-2 min-h-[44px] flex items-center rounded-lg text-xs font-semibold ${
                    isActive ? 'bg-[var(--brand)]/15 text-[var(--brand)]' : 'text-[var(--mut)]'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        )}
      </header>

      <main className="cosmos-container flex-1 w-full">
        <Outlet />
      </main>

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
      />
      <AlertsDrawer open={alertsOpen} onClose={() => setAlertsOpen(false)} />
    </div>
  );
}
