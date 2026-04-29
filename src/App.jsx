import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppProvider } from './context/AppContext';
import Layout from './components/Layout/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Income from './pages/Income';
import Expense from './pages/Expense';
import Loans from './pages/Loans';
import Investments from './pages/Investments';
import ActivityLog from './pages/ActivityLog';
import Changelog from './pages/Changelog';
import Settings from './pages/Settings';

function ProtectedApp() {
  const { isAuthed, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: '#0d1117' }}>
        <p style={{ color: '#484f58', fontSize: '14px' }}>載入 Google API 中...</p>
      </div>
    );
  }

  if (!isAuthed) return <Login />;

  return (
    <AppProvider>
      <Layout>
        <Routes>
          <Route path="/"              element={<Dashboard />} />
          <Route path="/income"        element={<Income />} />
          <Route path="/expense"       element={<Expense />} />
          <Route path="/loans"         element={<Loans />} />
          <Route path="/investments"   element={<Investments />} />
          <Route path="/activity-log"  element={<ActivityLog />} />
          <Route path="/changelog"     element={<Changelog />} />
          <Route path="/settings"      element={<Settings />} />
          <Route path="*"              element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </AppProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ProtectedApp />
      </AuthProvider>
    </BrowserRouter>
  );
}
