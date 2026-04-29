import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import logo from '../../assets/nj_investment_logo.png';

const NAV_GROUPS = [
  { type: 'item',  to: '/',             label: '儀表板',     icon: '◈' },
  { type: 'group', label: '收支管理' },
  { type: 'item',  to: '/income',       label: '月收入',     icon: '↑' },
  { type: 'item',  to: '/expense',      label: '月支出',     icon: '↓' },
  { type: 'group', label: '資產管理' },
  { type: 'item',  to: '/loans',        label: '貸款管理',   icon: '◆' },
  { type: 'item',  to: '/investments',  label: '投資組合',   icon: '◎' },
  { type: 'group', label: '系統' },
  { type: 'item',  to: '/activity-log', label: '操作記錄',   icon: '≡' },
  { type: 'item',  to: '/changelog',    label: '版本記錄',   icon: '◷' },
  { type: 'item',  to: '/settings',     label: '系統設定',   icon: '⚙' },
];

export default function Sidebar({ open, onClose }) {
  const { user, signOut } = useAuth();

  return (
    <aside
      style={{
        width: '240px',
        background: 'linear-gradient(180deg, #0d1117 0%, #161b22 100%)',
        borderRight: '1px solid #21262d',
        position: 'fixed', left: 0, top: 0, height: '100%',
        zIndex: 30, display: 'flex', flexDirection: 'column',
        transform: open ? 'translateX(0)' : 'translateX(-100%)',
        transition: 'transform 0.25s ease',
      }}
      className="sidebar-desktop"
    >
      <style>{`@media (min-width: 768px) { .sidebar-desktop { transform: translateX(0) !important; } }`}</style>

      {/* Logo 區 */}
      <div style={{ borderBottom: '1px solid #21262d', padding: '0' }}>
        <div style={{ height: '2px', background: 'linear-gradient(90deg, transparent, #388bfd 30%, #8b5cf6 60%, transparent)' }} />
        <div style={{ padding: '14px 16px 12px' }}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3" style={{ flex: 1, minWidth: 0 }}>
              <img src={logo} alt="logo"
                style={{ width: '36px', height: '36px', objectFit: 'contain', borderRadius: '8px', flexShrink: 0 }} />
              <p style={{ fontSize: '13px', fontWeight: 700, color: '#e6edf3', margin: 0, letterSpacing: '0.02em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                盈佳投資管理系統
              </p>
            </div>
            <button onClick={onClose}
              style={{ color: '#6e7681', background: 'none', border: 'none', fontSize: '18px', cursor: 'pointer', flexShrink: 0 }}
              className="md:hidden">✕</button>
          </div>
          <div style={{ marginTop: '6px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <div style={{ flex: 1, height: '1px', background: 'linear-gradient(90deg, rgba(56,139,253,0.4), transparent)' }} />
            <span style={{ fontSize: '10px', color: '#6e7681', letterSpacing: '0.08em', fontWeight: 600 }}>
              Investment Management
            </span>
            <div style={{ flex: 1, height: '1px', background: 'linear-gradient(90deg, transparent, rgba(56,139,253,0.4))' }} />
          </div>
        </div>
      </div>

      {/* 導覽 */}
      <nav className="flex-1 py-4 overflow-y-auto">
        {NAV_GROUPS.map((item, idx) => {
          if (item.type === 'group') {
            return (
              <div key={`group-${idx}`} style={{ margin: '10px 16px 4px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '10px', color: '#484f58', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', whiteSpace: 'nowrap' }}>{item.label}</span>
                <div style={{ flex: 1, height: '1px', background: '#21262d' }} />
              </div>
            );
          }
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              onClick={onClose}
              className={({ isActive }) => [
                'flex items-center gap-3 mx-3 px-3 py-2.5 rounded-lg text-sm transition-all mb-0.5',
                isActive ? 'font-semibold' : 'hover:bg-white/5'
              ].join(' ')}
              style={({ isActive }) => isActive
                ? { background: 'rgba(56,139,253,0.15)', color: '#58a6ff', boxShadow: 'inset 2px 0 0 #388bfd' }
                : { color: '#6e7681' }
              }
            >
              <span className="text-base w-5 text-center font-mono">{item.icon}</span>
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      {/* 使用者區 */}
      <div className="px-4 py-4" style={{ borderTop: '1px solid #21262d' }}>
        {user && (
          <div className="flex items-center gap-3 px-2 py-2 mb-2 rounded-lg" style={{ background: '#1c2128' }}>
            {user.picture
              ? <img src={user.picture} alt={user.name} className="w-8 h-8 rounded-full flex-shrink-0" />
              : <div className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0"
                  style={{ background: '#1f6feb', color: '#fff' }}>{user.name?.[0] || 'U'}</div>
            }
            <div className="min-w-0">
              <p className="text-xs font-medium truncate" style={{ color: '#c9d1d9' }}>{user.name}</p>
              <p className="text-xs truncate" style={{ color: '#484f58' }}>{user.email}</p>
            </div>
          </div>
        )}
        <button onClick={signOut}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs transition-colors"
          style={{ color: '#6e7681' }}
          onMouseEnter={e => { e.currentTarget.style.color = '#f85149'; e.currentTarget.style.background = 'rgba(248,81,73,0.1)'; }}
          onMouseLeave={e => { e.currentTarget.style.color = '#6e7681'; e.currentTarget.style.background = 'transparent'; }}
        >⏻ 登出</button>
      </div>
    </aside>
  );
}
