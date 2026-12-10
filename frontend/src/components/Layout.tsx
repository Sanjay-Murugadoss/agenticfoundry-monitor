import React, { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { Bell, Command, HelpCircle, Menu, Palette, RefreshCw, X } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { RoleView, useAuth } from '../lib/auth';
import { isValidTheme, THEMES, ThemeId } from '../lib/theme';
import { useSseTelemetry } from '../lib/sse';
import { AlertsDrawer } from './AlertsDrawer';
import { CommandPalette } from './CommandPalette';
import { QuickGuideModal } from './QuickGuideModal';

export function Layout() {
  const { roleView, setRoleView, isAdmin } = useAuth();
  const qc = useQueryClient();
  const [syncing, setSyncing] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const [theme, setTheme] = useState<ThemeId>(() => {
    const saved = localStorage.getItem('af_theme');
    if (saved === 'light') return 'maritime-light';
    if (isValidTheme(saved)) return saved;
    return 'oceanic-dark';
  });

  useSseTelemetry(true);

  const { data: health } = useQuery({
    queryKey: ['health'],
    queryFn: async () => (await api.get('/health')).data,
    refetchInterval: 60000,
  });

  const { data: metrics } = useQuery({
    queryKey: ['metrics-badge', roleView],
    queryFn: async () => (await api.get('/dashboard/metrics', { params: { range: '7d', role: roleView } })).data,
    refetchInterval: 60000,
  });

  const { data: alerts = [] } = useQuery({
    queryKey: ['alerts'],
    queryFn: async () => (await api.get('/alerts')).data,
    refetchInterval: 60000,
  });

  const n8nOnline = Boolean(health?.n8n?.connected || health?.n8n?.reachable || health?.n8nConnected || health?.status === 'ok');
  const openAlerts = alerts.filter((a: any) => a.status === 'open').length;
  const reviewCount = Number(metrics?.reviewQueueCount || 0);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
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
    { to: '/run', label: 'Run & Upload' },
    { to: '/executions', label: 'Executions' },
    { to: '/marine', label: 'Parts & Maintenance' },
    { to: '/review', label: 'Fallout Review', badge: reviewCount },
    { to: '/knowledge', label: 'Knowledge Chat' },
    ...(isAdmin
      ? [
          { to: '/users', label: 'Users' },
          { to: '/access', label: 'Access' },
          { to: '/activity', label: 'Activity' },
          { to: '/settings', label: 'Settings' },
        ]
      : []),
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <header className="cosmos-header">
        <div className="cosmos-container py-2 flex items-center justify-between gap-2 h-full">
          <div className="flex items-center gap-2 overflow-x-auto">
            <NavLink to="/" className="font-bold text-sm tracking-tight flex items-center gap-1.5 no-underline shrink-0">
              <span className="af-gt text-base">⬡ AgenticFoundry</span>
              <span className="hidden xl:inline text-[11px] font-semibold opacity-70">Monitor</span>
            </NavLink>
            <span className="hidden lg:inline-flex items-center gap-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-full border border-[var(--bd)] shrink-0">
              <span className="af-live" style={{ backgroundColor: n8nOnline ? 'var(--ok)' : 'var(--warn)' }} />
              <span>LIVE · PP-OCRv4</span>
            </span>

            <nav className="hidden lg:flex items-center gap-0.5">
              {navLinks.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `px-2 py-1.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap flex items-center gap-1 ${
                      isActive
                        ? 'bg-[var(--brand)]/15 text-[var(--brand)]'
                        : 'text-[var(--mut)] hover:text-[var(--tx)]'
                    }`
                  }
                >
                  <span>{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="bg-[var(--warn)]/20 text-[var(--warn)] text-[10px] font-bold px-1.5 rounded-full">
                      {item.badge}
                    </span>
                  )}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <select
              value={roleView}
              onChange={(e) => setRoleView(e.target.value as RoleView)}
              className="cosmos-input text-[11px] font-semibold py-1"
              aria-label="View as role"
            >
              <option value="Admin">View as: Admin</option>
              <option value="Priya">View as: User (Priya)</option>
              <option value="Rahul">View as: User (Rahul)</option>
              <option value="Anita">View as: User (Anita)</option>
            </select>

            <div className="hidden sm:flex items-center cosmos-input py-0 px-1.5 gap-1">
              <Palette className="w-3.5 h-3.5 text-[var(--brand)]" />
              <select
                value={theme}
                onChange={(e) => setTheme(e.target.value as ThemeId)}
                className="bg-transparent text-[11px] font-semibold outline-none py-1 cursor-pointer"
                aria-label="Color theme"
              >
                {THEMES.map((t) => (
                  <option key={t.id} value={t.id}>{t.label}</option>
                ))}
              </select>
            </div>

            <button
              onClick={() => setGuideOpen(true)}
              className="cosmos-input hidden sm:flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
              title="Quick-Start Guide"
            >
              <HelpCircle className="w-3.5 h-3.5 text-[var(--brand)]" />
              <span className="hidden xl:inline">Guide</span>
            </button>

            <button
              onClick={() => setCmdOpen(true)}
              className="cosmos-input hidden md:flex items-center gap-1 text-[11px] text-[var(--mut)] cursor-pointer"
              title="Command Palette (Ctrl+K)"
            >
              <Command className="w-3 h-3" />
              <span>K</span>
            </button>

            <button
              onClick={() => setAlertsOpen(true)}
              className="cosmos-input relative p-1.5 cursor-pointer"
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
              className="cosmos-input p-1.5 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            </button>

            <button
              className="lg:hidden cosmos-input p-1.5 min-h-[40px]"
              onClick={() => setMobileOpen((o) => !o)}
              aria-label="Toggle menu"
            >
              {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <nav className="lg:hidden cosmos-container pt-0 pb-3 flex flex-wrap gap-1.5 bg-[var(--card)] border-b border-[var(--bd)]">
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
        onToggleTheme={() => setTheme((t) => (t === 'oceanic-dark' ? 'maritime-light' : 'oceanic-dark'))}
      />
      <AlertsDrawer open={alertsOpen} onClose={() => setAlertsOpen(false)} />
      <QuickGuideModal open={guideOpen} onClose={() => setGuideOpen(false)} />
    </div>
  );
}
