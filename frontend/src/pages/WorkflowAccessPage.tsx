import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, RefreshCw } from 'lucide-react';
import { api, formatApiError } from '../lib/api';
import { SkeletonLoader } from '../components/SkeletonLoader';
import { EmptyState } from '../components/EmptyState';

export function WorkflowAccessPage() {
  const qc = useQueryClient();
  const [wfId, setWfId] = useState('');
  const [selectedUsers, setSelectedUsers] = useState<number[]>([]);
  const [isDefault, setIsDefault] = useState(false);
  const [saved, setSaved] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);

  const {
    data: workflows = [],
    isLoading: wfLoading,
    error: wfError,
    refetch: refetchWf,
  } = useQuery({
    queryKey: ['workflows'],
    queryFn: async () => (await api.get('/workflows')).data,
  });

  const {
    data: users = [],
    isLoading: usersLoading,
    error: usersError,
    refetch: refetchUsers,
  } = useQuery({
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
    setSaved('');
    setSaveError('');
    setSaving(true);
    try {
      await api.put(`/access/${wfId}`, { user_ids: selectedUsers, is_default: isDefault });
      setSaved('Access rules saved.');
      await qc.invalidateQueries({ queryKey: ['workflows'] });
      await qc.invalidateQueries({ queryKey: ['access', wfId] });
    } catch (err: any) {
      setSaveError(formatApiError(err, 'Failed to save access rules.'));
    } finally {
      setSaving(false);
    }
  };

  const nonAdminUsers = users.filter((u: any) => u.role !== 'admin');
  const loadError = wfError || usersError;

  return (
    <div className="af-card p-5 space-y-4 max-w-xl">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-lg font-bold flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[var(--brand)]" />
          <span>Workflow & Vessel Access Matrix</span>
        </h1>
        <button
          type="button"
          onClick={() => {
            refetchWf();
            refetchUsers();
          }}
          className="cosmos-input px-2.5 py-1.5 text-xs flex items-center gap-1 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {loadError ? (
        <div className="rounded-lg border border-[var(--bad)]/40 bg-[var(--bad)]/10 p-3 text-xs text-[var(--bad)] space-y-2">
          <div>{formatApiError(loadError, 'Unable to load workflows and users.')}</div>
          <button
            type="button"
            onClick={() => {
              refetchWf();
              refetchUsers();
            }}
            className="cosmos-input px-3 py-1.5 text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : wfLoading || usersLoading ? (
        <SkeletonLoader rows={4} height={36} />
      ) : workflows.length === 0 ? (
        <EmptyState
          title="No workflows available"
          description="Workflows and vessels will appear here once synced or seeded."
        />
      ) : (
        <>
          <div>
            <label className="block text-xs font-semibold text-[var(--mut)] mb-1">Select Workflow / Vessel</label>
            <select
              value={wfId}
              onChange={(e) => {
                setWfId(e.target.value);
                setSaved('');
              }}
              className="cosmos-input w-full text-xs min-h-[44px]"
              aria-label="Select workflow"
            >
              {workflows.map((w: any) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          </div>

          <label className="flex items-center gap-2.5 text-xs cursor-pointer min-h-[36px]">
            <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />
            <span>Mark as default dashboard workflow</span>
          </label>

          <div className="space-y-2 pt-2 border-t border-[var(--bd)]">
            <div className="text-xs font-semibold text-[var(--mut)]">Non-admin engineers with access:</div>
            {nonAdminUsers.length === 0 ? (
              <p className="text-xs text-[var(--mut)]">No non-admin users registered yet.</p>
            ) : (
              nonAdminUsers.map((u: any) => (
                <label
                  key={u.id}
                  className="flex items-center gap-2.5 text-xs cursor-pointer rounded-lg border border-[var(--bd)] bg-[var(--card2)] px-3 py-2.5 min-h-[44px]"
                >
                  <input
                    type="checkbox"
                    checked={selectedUsers.includes(u.id)}
                    onChange={(e) =>
                      setSelectedUsers((prev) =>
                        e.target.checked ? [...prev, u.id] : prev.filter((id) => id !== u.id)
                      )
                    }
                  />
                  <span className="font-medium text-[var(--tx)]">{u.name}</span>
                  <span className="text-[var(--mut)]">({u.email})</span>
                </label>
              ))
            )}
          </div>

          {saveError && <div className="text-xs text-[var(--bad)]">{saveError}</div>}
          {saved && <div className="text-xs text-[var(--ok)] font-semibold">{saved}</div>}

          <button
            onClick={handleSave}
            disabled={!wfId || saving}
            className="af-btn-pri px-4 py-2.5 min-h-[44px] text-xs cursor-pointer"
          >
            {saving ? 'Saving…' : 'Save Access Rules'}
          </button>
        </>
      )}
    </div>
  );
}
