import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './lib/auth';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { SkeletonLoader } from './components/SkeletonLoader';

const Dashboard = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const FleetPage = lazy(() => import('./pages/FleetPage').then((m) => ({ default: m.FleetPage })));
const DocumentsPage = lazy(() => import('./pages/DocumentsPage').then((m) => ({ default: m.DocumentsPage })));
const ReportsPage = lazy(() => import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const TestingCentrePage = lazy(() => import('./pages/TestingCentrePage').then((m) => ({ default: m.TestingCentrePage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));
const ExecutionsPage = lazy(() => import('./pages/ExecutionsPage').then((m) => ({ default: m.ExecutionsPage })));
const ExecutionDetailPage = lazy(() => import('./pages/ExecutionDetailPage').then((m) => ({ default: m.ExecutionDetailPage })));
const ExecutionComparePage = lazy(() => import('./pages/ExecutionComparePage').then((m) => ({ default: m.ExecutionComparePage })));
const RunWorkflowPage = lazy(() => import('./pages/RunWorkflowPage').then((m) => ({ default: m.RunWorkflowPage })));
const MarinePartsPage = lazy(() => import('./pages/MarinePartsPage').then((m) => ({ default: m.MarinePartsPage })));
const FalloutReviewPage = lazy(() => import('./pages/FalloutReviewPage').then((m) => ({ default: m.FalloutReviewPage })));
const ShipKnowledgePage = lazy(() => import('./pages/ShipKnowledgePage').then((m) => ({ default: m.ShipKnowledgePage })));
const AgenticPipelinePage = lazy(() => import('./pages/AgenticPipelinePage').then((m) => ({ default: m.AgenticPipelinePage })));
const UsersPage = lazy(() => import('./pages/UsersPage').then((m) => ({ default: m.UsersPage })));
const WorkflowAccessPage = lazy(() => import('./pages/WorkflowAccessPage').then((m) => ({ default: m.WorkflowAccessPage })));
const ActivityLogPage = lazy(() => import('./pages/ActivityLogPage').then((m) => ({ default: m.ActivityLogPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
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
            <Suspense fallback={<div className="p-6"><SkeletonLoader rows={5} height={40} /></div>}>
              <Routes>
                <Route path="/login" element={<Navigate to="/" replace />} />
                <Route element={<Layout />}>
                  <Route path="/" element={<Dashboard />} />
                  <Route path="/fleet" element={<FleetPage />} />
                  <Route path="/maintenance" element={<MarinePartsPage />} />
                  <Route path="/marine" element={<MarinePartsPage />} />
                  <Route path="/documents" element={<DocumentsPage />} />
                  <Route path="/run" element={<RunWorkflowPage />} />
                  <Route path="/executions" element={<ExecutionsPage />} />
                  <Route path="/executions/:id" element={<ExecutionDetailPage />} />
                  <Route path="/compare" element={<ExecutionComparePage />} />
                  <Route path="/review" element={<FalloutReviewPage />} />
                  <Route path="/knowledge" element={<ShipKnowledgePage />} />
                  <Route path="/workflows" element={<AgenticPipelinePage />} />
                  <Route path="/pipeline" element={<AgenticPipelinePage />} />
                  <Route path="/reports" element={<ReportsPage />} />
                  <Route path="/testing" element={<TestingCentrePage />} />
                  <Route path="/admin" element={<AdminOnlyRoute><AdminPage /></AdminOnlyRoute>} />
                  <Route path="/users" element={<AdminOnlyRoute><UsersPage /></AdminOnlyRoute>} />
                  <Route path="/access" element={<AdminOnlyRoute><WorkflowAccessPage /></AdminOnlyRoute>} />
                  <Route path="/activity" element={<AdminOnlyRoute><ActivityLogPage /></AdminOnlyRoute>} />
                  <Route path="/settings" element={<AdminOnlyRoute><SettingsPage /></AdminOnlyRoute>} />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;
