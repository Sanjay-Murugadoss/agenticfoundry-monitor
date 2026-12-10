import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';

export function WorkflowAccessPage() {
  const qc = useQueryClient();
  const [wfId, setWfId] = useState('');
  const [selectedUsers, setSelectedUsers] = useState<number[]>([]);
  const [isDefault, setIsDefault] = useState(false);
  const [saved, setSaved] = useState('');

  const { data: workflows = [] } = useQuery({
    queryKey: ['workflows'],
    queryFn: async () => (await api.get('/workflows')).data,
  });

  const { data: users = [] } = useQuery({
    queryKey: ['users'],
    queryFn: async () => (await api.get('/users')).data,
  });

  useEffect(() => {
    if (!wfId && workflows.length > 0) {
      setWfId(workflows[0].id);
    }
  }, [workflows, wfId]);

  const { data: access } = useQuery({
    queryKey: ['access', wfId],
    queryFn: async () => (await api.get(`/access/${wfId}`)).data,
    enabled: Boolean(wfId),
  });

  useEffect(() => {
    if (access) {
      setSelectedUsers(access.user_ids || []);
      setIsDefault(Boolean(access.is_default));
    }
  }, [access]);

  const handleSave = async () => {
    if (!wfId) return;
    await api.put(`/access/${wfId}`, { user_ids: selectedUsers, is_default: isDefault });
    setSaved('Access rules saved.');
    await qc.invalidateQueries({ queryKey: ['workflows'] });
  };

  return (
    <div className="af-card p-5 space-y-4 max-w-xl">
      <h1 className="text-lg font-bold">Workflow Access Matrix</h1>

      <select value={wfId} onChange={(e) => setWfId(e.target.value)} className="cosmos-input w-full text-xs">
        {workflows.map((w: any) => (
          <option key={w.id} value={w.id}>{w.name}</option>
        ))}
      </select>

      <label className="flex items-center gap-2 text-xs cursor-pointer">
        <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />
        Mark as default dashboard workflow
      </label>

      <div className="space-y-2 pt-2">
        <div className="text-xs font-semibold text-[var(--mut)]">Non-admin users with access:</div>
        {users
          .filter((u: any) => u.role !== 'admin')
          .map((u: any) => (
            <label key={u.id} className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={selectedUsers.includes(u.id)}
                onChange={(e) =>
                  setSelectedUsers((prev) =>
                    e.target.checked ? [...prev, u.id] : prev.filter((id) => id !== u.id)
                  )
                }
              />
              <span>{u.name} ({u.email})</span>
            </label>
          ))}
      </div>

      {saved && <div className="text-xs text-[var(--ok)]">{saved}</div>}

      <button onClick={handleSave} disabled={!wfId} className="af-btn-pri px-4 py-2 text-xs">
        Save Access Rules
      </button>
    </div>
  );
}
