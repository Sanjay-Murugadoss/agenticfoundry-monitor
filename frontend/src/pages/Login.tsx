import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { api, API_BASE_URL } from '../lib/api';
import { useAuth } from '../lib/auth';

export function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [waking, setWaking] = useState(false);

  useEffect(() => {
    api.get('/health').catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    setWaking(false);
    const wakeTimer = window.setTimeout(() => setWaking(true), 3000);
    try {
      await login(email.trim().toLowerCase(), password);
      navigate('/', { replace: true });
    } catch (err: any) {
      if (!err?.response) {
        setError(
          `Cannot reach backend (${API_BASE_URL}). If Render is waking up, wait a few seconds and try again.`
        );
      } else {
        setError(err?.response?.data?.detail || err?.message || 'Login failed');
      }
    } finally {
      window.clearTimeout(wakeTimer);
      setSubmitting(false);
      setWaking(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="cosmos-card fade-up w-full max-w-sm p-7">
        <div className="text-center mb-6">
          <div className="gt text-2xl font-bold mb-1">⬡ AgenticFoundry</div>
          <p className="text-xs text-[var(--mut)]">Sign in to continue</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1.5 text-[var(--mut)]">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@example.com"
              className="cosmos-input w-full"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5 text-[var(--mut)]">Password</label>
            <div className="relative">
              <input
                type={showPw ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="cosmos-input w-full pr-9"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--mut)] hover:text-[var(--tx)]"
                aria-label="Toggle password visibility"
              >
                {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="text-xs text-[var(--bad)] bg-[var(--bad)]/10 border border-[var(--bad)]/30 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <button type="submit" disabled={submitting} className="pri w-full py-2.5 text-sm">
            {submitting ? (waking ? 'Waking server & signing in…' : 'Signing in…') : 'Sign in'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => {
            setEmail('admin@example.com');
            setPassword('admin123');
            setError('');
          }}
          className="w-full mt-3 cosmos-input text-xs font-semibold text-[var(--mut)] hover:text-[var(--brand)] hover:border-[var(--brand)] cursor-pointer"
        >
          Fill demo admin (admin@example.com)
        </button>

        <p className="text-[11px] text-[var(--mut)] text-center mt-4">
          Forgot your password? Ask your admin to reset it.
        </p>
      </div>
    </div>
  );
}
