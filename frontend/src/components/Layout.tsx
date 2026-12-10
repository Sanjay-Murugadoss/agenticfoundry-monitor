import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Bell, Command, Menu, RefreshCw, X } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useSseTelemetry } from '../lib/sse';
import { AlertsDrawer } from './AlertsDrawer';
import { CommandPalette } from './CommandPalette';

export function Layout() {
  const { user, logout } = useAuth();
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

  useSseTelemetry(Boolean(user));

  const { data: health } = useQuery({
    queryKey: ['health'],
    queryFn: async () => (await api.get('/health')).data,
    refetchInterval: 60000,
  });
  const n8nOnline = Boolean(health?.n8n?.connected || health?.n8n?.reachable);
  const isWebhookMode = (health?.mode || health?.n8n?.mode) === 'webhook_only';

  const { data: alerts = [] } = useQuery({
    queryKey: ['alerts'],
    queryFn: async () => (await api.get('/alerts')).data,
    refetchInterval: 60000,
  });
  const openAlerts = alerts.filter((a: any) => a.status === 'open').length;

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

  const navLinks = [
    { to: '/', label: 'Dashboard', end: true },
    { to: '/executions', label: 'Executions' },
    { to: '/compare', label: 'Compare' },
    { to: '/run', label: 'Run' },
    ...(user?.role === 'admin'
      ? [
          { to: '/users', label: 'Users' },
          { to: '/access', label: 'Workflow access' },
          { to: '/activity', label: 'Activity log' },
          { to: '/settings', label: 'Settings' },
        ]
      : []),
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <header className="cosmos-header">
        <div className="cosmos-container py-2 flex items-center justify-between gap-2 h-full">
          <div className="flex items-center gap-4">
            <NavLink to="/" className="font-bold text-base tracking-tight flex items-center gap-1.5 no-underline">
              <span className="af-gt text-base">⬡ AgenticFoundry</span>
              <span className="hidden lg:inline text-[11px] font-semibold opacity-70">Monitor</span>
              <span
                className="af-live ml-1"
                style={{ backgroundColor: n8nOnline ? 'var(--ok)' : 'var(--bad)' }}
                title={n8nOnline ? (isWebhookMode ? 'LIVE · WEBHOOK TELEMETRY' : 'Connected') : 'Offline'}
              />
            </NavLink>

            <nav className="hidden md:flex items-center gap-0.5">
              {navLinks.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-[var(--brand)]/15 text-[var(--brand)]'
                        : 'text-[var(--mut)] hover:text-[var(--tx)]'
                    }`
                  }
                >
                  {item.label}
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
              title="Sync from n8n"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span className="hidden lg:inline">{syncing ? 'Syncing…' : 'Sync'}</span>
            </button>

            <button
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              className="cosmos-input text-xs cursor-pointer"
              title="Toggle theme"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? '☀️' : '🌙'}
            </button>

            <span className="hidden xl:inline text-xs text-[var(--mut)] px-1.5">{user?.name}</span>

            <button
              onClick={() => {
                logout();
                navigate('/login');
              }}
              className="cosmos-input text-xs font-semibold cursor-pointer hover:border-[var(--bad)]"
            >
              Sign out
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
                  `px-3 py-1.5 rounded-lg text-xs font-semibold ${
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
