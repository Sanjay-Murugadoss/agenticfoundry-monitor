import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';

export function ActivityLogPage() {
  const [event, setEvent] = useState('all');
  const [search, setSearch] = useState('');

  const { data: logs = [] } = useQuery({
    queryKey: ['activity', event, search],
    queryFn: async () =>
      (await api.get('/activity', { params: { event: event !== 'all' ? event : undefined, search: search || undefined } })).data,
  });

  return (
    <div className="space-y-4">
      <div className="af-card p-4 flex flex-wrap items-center gap-2">
        <select value={event} onChange={(e) => setEvent(e.target.value)} className="cosmos-input text-xs">
          <option value="all">All events</option>
          <option value="login">Logins</option>
          <option value="failed_login">Failed logins</option>
          <option value="run_started">Runs started</option>
          <option value="retry">Retries</option>
          <option value="admin_change">Admin changes</option>
        </select>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search details or user…"
          className="cosmos-input text-xs w-56"
        />
      </div>

      <div className="af-card p-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="text-[var(--mut)] border-b border-[var(--bd)]">
              <th className="py-2 pr-3">When</th>
              <th className="py-2 pr-3">User</th>
              <th className="py-2 pr-3">Event</th>
              <th className="py-2 pr-3">Details</th>
              <th className="py-2">IP</th>
            </tr>
          </thead>
          <tbody>
            {logs.map((l: any) => (
              <tr key={l.id} className="border-b border-[var(--bd)]/50">
                <td className="py-2 pr-3 text-[var(--mut)]">{new Date(l.created_at).toLocaleString()}</td>
                <td className="py-2 pr-3">{l.user_name || '—'}</td>
                <td className="py-2 pr-3 font-mono">{l.event_type}</td>
                <td className="py-2 pr-3">{l.details}</td>
                <td className="py-2 font-mono text-[var(--mut)]">{l.ip_address}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-[11px] text-[var(--mut)] mt-3">
          Entries are kept for 7 days, then pruned automatically during background sync.
        </p>
      </div>
    </div>
  );
}
