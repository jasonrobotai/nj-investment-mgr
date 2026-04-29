import { useState } from 'react';
import Sidebar from './Sidebar';
import { useApp } from '../../context/AppContext';

function ErrorBanner() {
  const { error, clearError } = useApp();
  if (!error) return null;
  return (
    <div style={{
      background: 'rgba(248,81,73,0.1)', border: '1px solid rgba(248,81,73,0.3)',
      borderRadius: '8px', padding: '12px 16px', margin: '0 0 16px 0',
      display: 'flex', alignItems: 'center', gap: '10px'
    }}>
      <span>❌</span>
      <p style={{ flex: 1, fontSize: '13px', color: '#f85149', margin: 0 }}>{error}</p>
      <button onClick={clearError}
        style={{ background: 'none', border: 'none', color: '#6e7681', fontSize: '18px', cursor: 'pointer' }}>×</button>
    </div>
  );
}

export default function Layout({ children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="flex h-screen" style={{ background: '#0d1117' }}>
      {sidebarOpen && (
        <div className="fixed inset-0 z-20 md:hidden"
          style={{ background: 'rgba(0,0,0,0.55)' }}
          onClick={() => setSidebarOpen(false)} />
      )}
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <main className="flex-1 overflow-y-auto md:ml-60">
        <div className="flex items-center gap-3 px-4 py-3 sticky top-0 z-10 md:hidden"
          style={{ background: '#0d1117', borderBottom: '1px solid #21262d' }}>
          <button onClick={() => setSidebarOpen(true)}
            style={{ color: '#8b949e', background: 'none', border: 'none', fontSize: '22px', cursor: 'pointer' }}>☰</button>
          <span className="text-sm font-bold" style={{ color: '#e6edf3' }}>盈佳投資管理系統</span>
        </div>
        <div className="p-4 md:p-8 max-w-7xl mx-auto">
          <ErrorBanner />
          {children}
        </div>
      </main>
    </div>
  );
}
