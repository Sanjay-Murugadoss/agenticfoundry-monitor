import React, { createContext, useContext } from 'react';

export interface OperatorUser {
  id: number;
  name: string;
  email: string;
  role: 'admin' | 'user';
}

const DEFAULT_OPERATOR: OperatorUser = {
  id: 1,
  name: 'Fleet Operator',
  email: 'operator@agenticfoundry.org',
  role: 'admin',
};

interface AuthContextValue {
  user: OperatorUser;
  loading: boolean;
}

const AuthContext = createContext<AuthContextValue>({
  user: DEFAULT_OPERATOR,
  loading: false,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  return (
    <AuthContext.Provider value={{ user: DEFAULT_OPERATOR, loading: false }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  return useContext(AuthContext);
}
