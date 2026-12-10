import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './lib/auth';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { Dashboard } from './pages/Dashboard';
import { ExecutionsPage } from './pages/ExecutionsPage';
import { ExecutionDetailPage } from './pages/ExecutionDetailPage';
import { ExecutionComparePage } from './pages/ExecutionComparePage';
import { RunWorkflowPage } from './pages/RunWorkflowPage';
import { MarinePartsPage } from './pages/MarinePartsPage';
import { FalloutReviewPage } from './pages/FalloutReviewPage';
import { ShipKnowledgePage } from './pages/ShipKnowledgePage';
import { AgenticPipelinePage } from './pages/AgenticPipelinePage';
import { UsersPage } from './pages/UsersPage';
import { WorkflowAccessPage } from './pages/WorkflowAccessPage';
import { ActivityLogPage } from './pages/ActivityLogPage';
import { SettingsPage } from './pages/SettingsPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function AdminOnlyRoute({ children }: { children: React.ReactNode }) {
  const { isAdmin } = useAuth();
  if (!isAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/login" element={<Navigate to="/" replace />} />
              <Route element={<Layout />}>
                <Route path="/" element={<Dashboard />} />
                <Route path="/executions" element={<ExecutionsPage />} />
                <Route path="/executions/:id" element={<ExecutionDetailPage />} />
                <Route path="/compare" element={<ExecutionComparePage />} />
                <Route path="/run" element={<RunWorkflowPage />} />
                <Route path="/marine" element={<MarinePartsPage />} />
                <Route path="/review" element={<FalloutReviewPage />} />
                <Route path="/knowledge" element={<ShipKnowledgePage />} />
                <Route path="/pipeline" element={<AgenticPipelinePage />} />
                <Route path="/users" element={<AdminOnlyRoute><UsersPage /></AdminOnlyRoute>} />
                <Route path="/access" element={<AdminOnlyRoute><WorkflowAccessPage /></AdminOnlyRoute>} />
                <Route path="/activity" element={<AdminOnlyRoute><ActivityLogPage /></AdminOnlyRoute>} />
                <Route path="/settings" element={<AdminOnlyRoute><SettingsPage /></AdminOnlyRoute>} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;
