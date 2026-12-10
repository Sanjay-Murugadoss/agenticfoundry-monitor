import React, { createContext, useContext, useState } from 'react';

export type RoleView = 'Admin' | 'Priya' | 'Rahul' | 'Anita';

export interface OperatorUser {
  id: number;
  name: string;
  email: string;
  role: 'admin' | 'user';
}

interface AuthContextValue {
  user: OperatorUser;
  roleView: RoleView;
  setRoleView: (r: RoleView) => void;
  isAdmin: boolean;
  loading: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [roleView, setRoleViewState] = useState<RoleView>(() => {
    const saved = localStorage.getItem('af_role_view');
    if (saved === 'Priya' || saved === 'Rahul' || saved === 'Anita') return saved;
    return 'Admin';
  });

  const setRoleView = (r: RoleView) => {
    setRoleViewState(r);
    localStorage.setItem('af_role_view', r);
  };

  const isAdmin = roleView === 'Admin';
  const user: OperatorUser = {
    id: 1,
    name: roleView === 'Admin' ? 'Admin' : roleView,
    email: roleView === 'Admin' ? 'admin@example.com' : `${roleView.toLowerCase()}@agenticfoundry.org`,
    role: isAdmin ? 'admin' : 'user',
  };

  return (
    <AuthContext.Provider value={{ user, roleView, setRoleView, isAdmin, loading: false }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
