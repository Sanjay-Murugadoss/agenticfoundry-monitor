import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { api } from '../lib/api';

export function UsersPage() {
  const qc = useQueryClient();
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'user' | 'admin'>('user');
  const [err, setErr] = useState('');

  const { data: users = [] } = useQuery({
    queryKey: ['users'],
    queryFn: async () => (await api.get('/users')).data,
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    try {
      await api.post('/users', { name, email, password, role });
      setShowAdd(false);
      setName('');
      setEmail('');
      setPassword('');
      await qc.invalidateQueries({ queryKey: ['users'] });
    } catch (ex: any) {
      setErr(ex?.response?.data?.detail || 'Failed to create user');
    }
  };

  const toggleActive = async (u: any) => {
    await api.patch(`/users/${u.id}`, { is_active: !u.is_active });
    await qc.invalidateQueries({ queryKey: ['users'] });
  };

  const resetPw = async (u: any) => {
    const pw = window.prompt(`New password for ${u.email}:`);
    if (!pw) return;
    await api.post(`/users/${u.id}/reset-password`, { password: pw });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold">User Management</h1>
        <button onClick={() => setShowAdd(true)} className="af-btn-pri px-3 py-1.5 text-xs flex items-center gap-1.5">
          <Plus className="w-3.5 h-3.5" /> Add user
        </button>
      </div>

      {showAdd && (
        <form onSubmit={handleCreate} className="af-card p-4 grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
          <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" className="cosmos-input text-xs" />
          <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="cosmos-input text-xs" />
          <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" className="cosmos-input text-xs" />
          <div className="flex gap-2">
            <select value={role} onChange={(e) => setRole(e.target.value as any)} className="cosmos-input text-xs">
              <option value="user">User</option>
              <option value="admin">Admin</option>
            </select>
            <button type="submit" className="af-btn-pri px-3 py-1.5 text-xs">Create</button>
          </div>
          {err && <div className="text-xs text-[var(--bad)] sm:col-span-4">{err}</div>}
        </form>
      )}

      <div className="af-card p-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="text-[var(--mut)] border-b border-[var(--bd)]">
              <th className="py-2 pr-3">Name</th>
              <th className="py-2 pr-3">Email</th>
              <th className="py-2 pr-3">Role</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u: any) => (
              <tr key={u.id} className="border-b border-[var(--bd)]/50">
                <td className="py-2.5 pr-3 font-semibold">{u.name}</td>
                <td className="py-2.5 pr-3 text-[var(--mut)]">{u.email}</td>
                <td className="py-2.5 pr-3">{u.role}</td>
                <td className="py-2.5 pr-3">
                  <span className={u.is_active ? 'text-[var(--ok)]' : 'text-[var(--bad)]'}>
                    {u.is_active ? 'Active' : 'Disabled'}
                  </span>
                </td>
                <td className="py-2.5 text-right space-x-2">
                  <button onClick={() => resetPw(u)} className="cosmos-input text-[11px] cursor-pointer">
                    Reset password
                  </button>
                  <button onClick={() => toggleActive(u)} className="cosmos-input text-[11px] cursor-pointer">
                    {u.is_active ? 'Disable' : 'Enable'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
