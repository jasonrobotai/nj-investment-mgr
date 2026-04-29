import { useApp } from '../context/AppContext';
import { format, parseISO, isValid } from 'date-fns';

const ACTION_COLORS = {
  CREATE: { bg: 'rgba(35,134,54,0.15)', color: '#3fb950', label: '新增' },
  UPDATE: { bg: 'rgba(56,139,253,0.15)', color: '#58a6ff', label: '修改' },
  DELETE: { bg: 'rgba(248,81,73,0.15)', color: '#f85149', label: '刪除' },
};

const S = {
  th: { color: '#6e7681', padding: '0.75rem 1rem', fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', textAlign: 'left', background: '#0d1117', borderBottom: '1px solid #21262d' },
  td: { color: '#c9d1d9', padding: '0.75rem 1rem', borderBottom: '1px solid #21262d', fontSize: '0.875rem' },
};

export default function ActivityLog() {
  const { data } = useApp();
  const logs = [...(data.activity_log || [])].sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  function fmtTime(ts) {
    try {
      const d = parseISO(ts);
      return isValid(d) ? format(d, 'yyyy/MM/dd HH:mm:ss') : ts;
    } catch { return ts; }
  }

  return (
    <div>
      <h1 className="text-xl font-bold mb-6" style={{ color: '#e6edf3' }}>操作記錄</h1>

      <div style={{ background: '#161b22', border: '1px solid #21262d', borderRadius: '12px', overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={S.th}>時間</th>
                <th style={S.th}>動作</th>
                <th style={S.th}>摘要</th>
                <th style={S.th}>異動欄位</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <tr><td colSpan={4} style={{ ...S.td, textAlign: 'center', color: '#484f58' }}>尚無操作記錄</td></tr>
              ) : logs.map(log => {
                const ac = ACTION_COLORS[log.action] || { bg: 'rgba(139,148,158,0.15)', color: '#8b949e', label: log.action };
                let changedFields = null;
                if (log.changedFields) {
                  try { changedFields = JSON.parse(log.changedFields); } catch {}
                }
                return (
                  <tr key={log.id} style={{ borderBottom: '1px solid #21262d' }}
                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.02)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                    <td style={{ ...S.td, whiteSpace: 'nowrap', color: '#8b949e', fontSize: '0.8rem' }}>{fmtTime(log.timestamp)}</td>
                    <td style={S.td}>
                      <span style={{ background: ac.bg, color: ac.color, fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '20px' }}>
                        {ac.label}
                      </span>
                    </td>
                    <td style={S.td}>{log.summary}</td>
                    <td style={{ ...S.td, fontSize: '0.75rem' }}>
                      {changedFields && Object.keys(changedFields).length > 0 ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                          {Object.entries(changedFields).map(([k, v]) => (
                            <span key={k} style={{ background: '#0d1117', border: '1px solid #30363d', borderRadius: '4px', padding: '1px 6px', color: '#6e7681', fontSize: '11px' }}>
                              {k}: <span style={{ color: '#f85149' }}>{String(v.before)}</span> → <span style={{ color: '#3fb950' }}>{String(v.after)}</span>
                            </span>
                          ))}
                        </div>
                      ) : <span style={{ color: '#484f58' }}>—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
