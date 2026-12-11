import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  Anchor,
  BarChart3,
  Bell,
  ChevronDown,
  Command,
  FileText,
  FlaskConical,
  HelpCircle,
  History,
  KeyRound,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Palette,
  RefreshCw,
  Settings,
  ShieldAlert,
  UploadCloud,
  Users,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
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
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [syncing, setSyncing] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [adminMenuOpen, setAdminMenuOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));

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

  const { data: testingStatus } = useQuery({
    queryKey: ['testing-status'],
    queryFn: async () => (await api.get('/testing/status')).data,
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
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setAdminMenuOpen(false);
        setMobileOpen(false);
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

  const primaryLinks = [
    { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/fleet', label: 'Fleet', icon: Anchor },
    { to: '/maintenance', label: 'Maintenance', icon: Wrench },
    { to: '/documents', label: 'Documents', icon: FileText },
    { to: '/run', label: 'Upload & OCR', icon: UploadCloud },
    { to: '/executions', label: 'Workflows', icon: History },
    { to: '/review', label: 'Fallout', icon: ShieldAlert, badge: reviewCount },
    { to: '/knowledge', label: 'Knowledge', icon: MessageSquare },
    { to: '/reports', label: 'Reports', icon: BarChart3 },
    { to: '/testing', label: 'Testing', icon: FlaskConical },
  ];

  const mobileBottomLinks = [
    { to: '/', label: 'Home', icon: LayoutDashboard, end: true },
    { to: '/fleet', label: 'Fleet', icon: Anchor },
    { to: '/maintenance', label: 'Tasks', icon: Wrench },
    { to: '/documents', label: 'Docs', icon: FileText },
  ];

  const adminLinks = [
    { to: '/admin', label: 'Admin Hub', icon: Settings },
    { to: '/users', label: 'Users', icon: Users },
    { to: '/access', label: 'Workflow Access', icon: KeyRound },
    { to: '/activity', label: 'Activity Log', icon: Activity },
    { to: '/settings', label: 'Settings & Diagnostics', icon: Settings },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <header className="cosmos-header">
        {/* Row 1: Brand + Right Utility Controls (Zero Overlap Guaranteed) */}
        <div className="cosmos-container py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <NavLink to="/" className="font-bold text-sm tracking-tight flex items-center gap-1.5 no-underline">
              <span className="af-gt text-base">⬡ AgenticFoundry</span>
              <span className="hidden sm:inline text-[11px] font-semibold opacity-70">Monitor</span>
            </NavLink>
            <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-full border border-[var(--bd)]">
              <span className="af-live" style={{ backgroundColor: n8nOnline ? 'var(--ok)' : 'var(--warn)' }} />
              <span>{n8nOnline ? 'LIVE · PP-OCRv4' : 'CONNECTING…'}</span>
            </span>
            <NavLink
              to="/testing"
              className="hidden sm:inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border border-[var(--bd)] no-underline"
              style={{
                color: testingStatus?.testingMode === 'live_gemini' ? 'var(--brand)' : 'var(--ok)',
              }}
              title="Switch Demo / Live Gemini Testing Mode"
            >
              {testingStatus?.testingMode === 'live_gemini' ? 'LIVE GEMINI' : 'DEMO / MOCK'}
            </NavLink>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <select
              value={roleView}
              onChange={(e) => setRoleView(e.target.value as RoleView)}
              className="cosmos-input text-[11px] font-semibold py-1"
              aria-label="View as role"
            >
              <option value="Admin">View: Admin</option>
              <option value="Priya">View: Priya</option>
              <option value="Rahul">View: Rahul</option>
              <option value="Anita">View: Anita</option>
            </select>

            <div className="hidden sm:flex items-center cosmos-input py-0 px-1.5 gap-1">
              <Palette className="w-3.5 h-3.5 text-[var(--brand)] shrink-0" />
              <select
                value={theme}
                onChange={(e) => setTheme(e.target.value as ThemeId)}
                className="bg-transparent text-[11px] font-semibold outline-none py-1 cursor-pointer max-w-[140px]"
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
              <span className="hidden md:inline">Guide</span>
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
              className="md:hidden cosmos-input p-1.5 min-h-[40px]"
              onClick={() => setMobileOpen((o) => !o)}
              aria-label="Toggle menu"
            >
              {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Row 2: Clean Desktop Navigation Tabs (Zero Overlap) */}
        <div className="hidden md:block border-t border-[var(--bd)]/60">
          <nav className="cosmos-container py-1.5 flex items-center gap-1 flex-wrap">
            {primaryLinks.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    `px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                      isActive
                        ? 'bg-[var(--brand)]/15 text-[var(--brand)]'
                        : 'text-[var(--mut)] hover:text-[var(--tx)]'
                    }`
                  }
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="bg-[var(--warn)]/20 text-[var(--warn)] text-[10px] font-bold px-1.5 rounded-full">
                      {item.badge}
                    </span>
                  )}
                </NavLink>
              );
            })}

            {isAdmin && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAdminMenuOpen((v) => !v)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-[var(--mut)] hover:text-[var(--tx)] flex items-center gap-1.5 cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>Admin</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                {adminMenuOpen && (
                  <div
                    className="absolute left-0 top-full mt-1.5 w-52 af-card p-1.5 shadow-xl z-50"
                    onMouseLeave={() => setAdminMenuOpen(false)}
                  >
                    {adminLinks.map((a) => {
                      const AIcon = a.icon;
                      return (
                        <button
                          key={a.to}
                          onClick={() => {
                            setAdminMenuOpen(false);
                            navigate(a.to);
                          }}
                          className="w-full text-left px-3 py-2 rounded-lg text-xs font-semibold hover:bg-[var(--brand)]/15 hover:text-[var(--brand)] flex items-center gap-2 cursor-pointer"
                        >
                          <AIcon className="w-3.5 h-3.5" />
                          <span>{a.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </nav>
        </div>

        {mobileOpen && (
          <nav className="md:hidden cosmos-container pt-0 pb-3 flex flex-wrap gap-1.5 bg-[var(--card)] border-b border-[var(--bd)]">
            {[...primaryLinks, ...(isAdmin ? adminLinks : [])].map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    `px-3 py-2 min-h-[44px] flex items-center gap-1.5 rounded-lg text-xs font-semibold ${
                      isActive ? 'bg-[var(--brand)]/15 text-[var(--brand)]' : 'text-[var(--mut)]'
                    }`
                  }
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>
        )}
      </header>

      <main className="cosmos-container flex-1 w-full pb-24 md:pb-6">
        {!isOnline && (
          <div className="mb-3 af-card border-[var(--warn)]/50 bg-[var(--warn)]/10 p-3 flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 font-semibold text-[var(--warn)]">
              <WifiOff className="w-4 h-4" />
              <span>You are offline. Showing cached assets — live actions will resume when reconnected.</span>
            </span>
            <button onClick={() => window.location.reload()} className="cosmos-input text-xs px-2.5 py-1">
              Retry
            </button>
          </div>
        )}
        <Outlet />
      </main>

      {/* Mobile Bottom Quick-Nav Bar (One-Thumb Easy Navigation) */}
      <nav aria-label="Mobile navigation" className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[var(--card)] border-t border-[var(--bd)] flex items-center justify-around py-1 px-1 backdrop-blur-md">
        {mobileBottomLinks.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center min-h-[46px] min-w-[56px] px-2 rounded-lg text-[11px] font-semibold ${
                  isActive ? 'text-[var(--brand)]' : 'text-[var(--mut)]'
                }`
              }
            >
              <Icon className="w-4 h-4 mb-0.5" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileOpen((o) => !o)}
          className={`flex flex-col items-center justify-center min-h-[46px] min-w-[56px] px-2 rounded-lg text-[11px] font-semibold cursor-pointer ${
            mobileOpen ? 'text-[var(--brand)]' : 'text-[var(--mut)]'
          }`}
          aria-label="More destinations"
        >
          <Menu className="w-4 h-4 mb-0.5" />
          <span>More</span>
        </button>
      </nav>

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
