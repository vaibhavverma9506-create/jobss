import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ThemeProvider } from './context/ThemeContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { Layout } from './components/Layout.jsx';
import { LoginPage } from './pages/LoginPage.jsx';
import { OverviewPage } from './pages/OverviewPage.jsx';
import { JobsPage } from './pages/JobsPage.jsx';
import { PendingApprovalPage } from './pages/PendingApprovalPage.jsx';
import { SentEmailsPage } from './pages/SentEmailsPage.jsx';
import { RepliesPage } from './pages/RepliesPage.jsx';
import { InterviewsPage } from './pages/InterviewsPage.jsx';
import { ResumesPage } from './pages/ResumesPage.jsx';
import { SettingsPage } from './pages/SettingsPage.jsx';

function ProtectedRoutes() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-500 text-sm">
        Loading CareerPilot AI...
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<OverviewPage />} />
        <Route path="/jobs" element={<JobsPage />} />
        <Route path="/pending" element={<PendingApprovalPage />} />
        <Route path="/sent" element={<SentEmailsPage />} />
        <Route path="/replies" element={<RepliesPage />} />
        <Route path="/interviews" element={<InterviewsPage />} />
        <Route path="/resumes" element={<ResumesPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <ProtectedRoutes />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
