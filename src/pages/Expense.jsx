import { useState, useMemo } from 'react';
import { v4 as uuid } from 'uuid';
import { format } from 'date-fns';
import { useApp } from '../context/AppContext';
import Modal from '../components/Common/Modal';
import { calcLoanMonthly } from '../utils/loanCalc';

const S = {
  th: { color: '#6e7681', padding: '0.75rem 1rem', fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', textAlign: 'left', background: '#0d1117', borderBottom: '1px solid #21262d' },
  td: { color: '#c9d1d9', padding: '0.75rem 1rem', borderBottom: '1px solid #21262d', fontSize: '0.875rem' },
  label: { fontSize: '0.75rem', fontWeight: 600, color: '#6e7681', marginBottom: '0.375rem', display: 'block' },
  input: { width: '100%', padding: '0.5rem 0.75rem', borderRadius: '8px', fontSize: '0.875rem', background: '#0d1117', border: '1px solid #30363d', color: '#e6edf3', outline: 'none' },
};

const EMPTY = { categoryId: '', categoryName: '', amount: '', currency: 'TWD', date: format(new Date(), 'yyyy-MM-dd'), notes: '' };

export default function Expense() {
  const { data, addRecord, editRecord, removeRecord, SHEETS } = useApp();
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [catForm, setCatForm] = useState({ name: '' });
  const [filterMonth, setFilterMonth] = useState(format(new Date(), 'yyyy-MM'));

  const categories = data.expense_categories || [];
  const records = data.expense || [];
  const loans = (data.loans || []).filter(l => l.status !== '已清償');

  // 計算當月貸款自動帶入金額
  const loanAutoItems = useMemo(() => {
    if (!filterMonth) return [];
    return loans.map(loan => {
      const monthly = calcLoanMonthly(loan);
      const catName = loan.repaymentType === '還息不還本'
        ? '利息費用（還息不還本）' : '利息費用（還本息）';
      return { loanId: loan.id, loanName: loan.name || loan.bank, catName, ...monthly };
    });
  }, [loans, filterMonth]);

  const filtered = useMemo(() =>
    records.filter(r => !filterMonth || r.date?.startsWith(filterMonth))
      .sort((a, b) => b.date.localeCompare(a.date))
  , [records, filterMonth]);

  const manualTotal    = useMemo(() => filtered.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0), [filtered]);
  const manualTotalTWD = useMemo(() => filtered.filter(r => (r.currency || 'TWD') === 'TWD').reduce((s, r) => s + (parseFloat(r.amount) || 0), 0), [filtered]);
  const manualTotalUSD = useMemo(() => filtered.filter(r => r.currency === 'USD').reduce((s, r) => s + (parseFloat(r.amount) || 0), 0), [filtered]);
  const loanAutoTotal = useMemo(() => loanAutoItems.reduce((s, l) => s + l.total, 0), [loanAutoItems]);
  const grandTotal = manualTotal + loanAutoTotal;

  function openAdd() { setForm({ ...EMPTY, date: format(new Date(), 'yyyy-MM-dd') }); setEditId(null); setModal('add'); }
  function openEdit(rec) {
    setForm({ categoryId: rec.categoryId, categoryName: rec.categoryName, amount: rec.amount, currency: rec.currency || 'TWD', date: rec.date, notes: rec.notes || '' });
    setEditId(rec.id); setModal('edit');
  }

  function handleCatChange(e) {
    const cat = categories.find(c => c.id === e.target.value);
    setForm(f => ({ ...f, categoryId: cat?.id || '', categoryName: cat?.name || '' }));
  }

  async function save() {
    if (!form.categoryName || !form.amount || !form.date) return;
    setSaving(true);
    try {
      const record = { ...form, amount: String(parseFloat(form.amount)), currency: form.currency || 'TWD' };
      if (editId) {
        await editRecord(SHEETS.EXPENSE, editId, record);
      } else {
        await addRecord(SHEETS.EXPENSE, { ...record, id: uuid(), autoFromLoan: 'false', loanId: '', createdAt: new Date().toISOString() });
      }
      setModal(null);
    } finally { setSaving(false); }
  }

  async function remove(id) {
    if (!confirm('確認刪除此筆支出？')) return;
    await removeRecord(SHEETS.EXPENSE, id);
  }

  async function addCategory() {
    if (!catForm.name.trim()) return;
    await addRecord(SHEETS.EXPENSE_CATEGORIES, { id: uuid(), name: catForm.name.trim(), isDefault: 'false', sortOrder: String(categories.length), createdAt: new Date().toISOString() });
    setCatForm({ name: '' });
  }

  async function removeCategory(id) {
    if (!confirm('確認刪除此分類？')) return;
    await removeRecord(SHEETS.EXPENSE_CATEGORIES, id);
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <h1 className="text-xl font-bold" style={{ color: '#e6edf3' }}>月支出</h1>
        <div className="flex gap-2 flex-wrap">
          <input type="month" value={filterMonth} onChange={e => setFilterMonth(e.target.value)}
            style={{ ...S.input, width: 'auto', padding: '0.4rem 0.6rem' }} />
          <button onClick={() => setModal('category')}
            className="px-3 py-2 rounded-lg text-sm"
            style={{ background: '#161b22', border: '1px solid #30363d', color: '#8b949e', cursor: 'pointer' }}>管理分類</button>
          <button onClick={openAdd}
            className="px-4 py-2 rounded-lg text-sm font-medium"
            style={{ background: 'rgba(248,81,73,0.12)', border: '1px solid rgba(248,81,73,0.3)', color: '#f85149', cursor: 'pointer' }}>+ 新增支出</button>
        </div>
      </div>

      {/* 統計卡 */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        <StatCard label="TWD 手動支出" value={`TWD ${manualTotalTWD.toLocaleString()}`} color="#f85149" />
        <StatCard label="USD 手動支出" value={`USD ${manualTotalUSD.toLocaleString()}`} color="#ffa657" />
        <StatCard label="貸款自動帶入" value={`TWD ${loanAutoTotal.toLocaleString()}`} color="#d2a679" sub={`${loanAutoItems.length} 筆貸款`} />
        <StatCard label="TWD 合計" value={`TWD ${(manualTotalTWD + loanAutoTotal).toLocaleString()}`} color="#e6edf3" />
      </div>

      {/* 貸款自動帶入區塊 */}
      {loanAutoItems.length > 0 && (
        <div className="mb-6">
          <h2 className="text-sm font-semibold mb-3" style={{ color: '#8b949e' }}>貸款自動帶入（{filterMonth}）</h2>
          <div style={{ background: '#161b22', border: '1px solid #21262d', borderRadius: '12px', overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={S.th}>貸款名稱</th>
                  <th style={S.th}>類型</th>
                  <th style={{ ...S.th, textAlign: 'right' }}>本金</th>
                  <th style={{ ...S.th, textAlign: 'right' }}>利息</th>
                  <th style={{ ...S.th, textAlign: 'right' }}>合計</th>
                </tr>
              </thead>
              <tbody>
                {loanAutoItems.map(item => (
                  <tr key={item.loanId}>
                    <td style={S.td}>{item.loanName}</td>
                    <td style={S.td}>
                      <span style={{ background: 'rgba(210,166,121,0.12)', color: '#d2a679', fontSize: '11px', padding: '2px 8px', borderRadius: '20px' }}>{item.catName}</span>
                    </td>
                    <td style={{ ...S.td, textAlign: 'right', color: '#8b949e' }}>NT$ {item.principal.toLocaleString()}</td>
                    <td style={{ ...S.td, textAlign: 'right', color: '#8b949e' }}>NT$ {item.interest.toLocaleString()}</td>
                    <td style={{ ...S.td, textAlign: 'right', fontWeight: 600, color: '#d2a679' }}>NT$ {item.total.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 手動支出表格 */}
      <div style={{ background: '#161b22', border: '1px solid #21262d', borderRadius: '12px', overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={S.th}>日期</th>
                <th style={S.th}>分類</th>
                <th style={{ ...S.th, textAlign: 'right' }}>金額</th>
                <th style={S.th}>備註</th>
                <th style={S.th}></th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={5} style={{ ...S.td, textAlign: 'center', color: '#484f58' }}>尚無支出記錄</td></tr>
              ) : filtered.map(rec => (
                <tr key={rec.id}
                  onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.02)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                  <td style={{ ...S.td, color: '#8b949e', whiteSpace: 'nowrap' }}>{rec.date}</td>
                  <td style={S.td}>
                    <span style={{ background: 'rgba(248,81,73,0.1)', color: '#f85149', fontSize: '12px', padding: '2px 8px', borderRadius: '20px' }}>{rec.categoryName}</span>
                  </td>
                  <td style={{ ...S.td, textAlign: 'right', fontWeight: 600, color: '#f85149' }}>
                    {rec.currency || 'TWD'} {parseFloat(rec.amount || 0).toLocaleString()}
                  </td>
                  <td style={{ ...S.td, color: '#6e7681', fontSize: '0.8rem' }}>{rec.notes || '—'}</td>
                  <td style={{ ...S.td, textAlign: 'right' }}>
                    <button onClick={() => openEdit(rec)} style={{ color: '#58a6ff', background: 'none', border: 'none', cursor: 'pointer', fontSize: '13px', marginRight: '8px' }}>編輯</button>
                    <button onClick={() => remove(rec.id)} style={{ color: '#f85149', background: 'none', border: 'none', cursor: 'pointer', fontSize: '13px' }}>刪除</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 新增/編輯 Modal */}
      <Modal open={modal === 'add' || modal === 'edit'} title={modal === 'edit' ? '編輯支出' : '新增支出'} onClose={() => setModal(null)}>
        <div className="grid grid-cols-1 gap-4">
          <div>
            <label style={S.label}>分類 *</label>
            <select value={form.categoryId} onChange={handleCatChange} style={S.input}
              onFocus={e => e.currentTarget.style.borderColor = '#388bfd'}
              onBlur={e => e.currentTarget.style.borderColor = '#30363d'}>
              <option value="">請選擇分類</option>
              {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label style={S.label}>幣別</label>
              <select value={form.currency} onChange={e => setForm(f => ({ ...f, currency: e.target.value }))} style={S.input}
                onFocus={e => e.currentTarget.style.borderColor = '#388bfd'}
                onBlur={e => e.currentTarget.style.borderColor = '#30363d'}>
                <option value="TWD">TWD（台幣）</option>
                <option value="USD">USD（美金）</option>
              </select>
            </div>
            <div className="col-span-2">
              <label style={S.label}>金額 *</label>
              <input type="number" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))}
                placeholder="0" style={S.input}
                onFocus={e => e.currentTarget.style.borderColor = '#388bfd'}
                onBlur={e => e.currentTarget.style.borderColor = '#30363d'} />
            </div>
          </div>
          <div>
            <label style={S.label}>日期 *</label>
            <input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))}
              style={S.input}
              onFocus={e => e.currentTarget.style.borderColor = '#388bfd'}
              onBlur={e => e.currentTarget.style.borderColor = '#30363d'} />
          </div>
          <div>
            <label style={S.label}>備註</label>
            <input value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
              placeholder="選填" style={S.input}
              onFocus={e => e.currentTarget.style.borderColor = '#388bfd'}
              onBlur={e => e.currentTarget.style.borderColor = '#30363d'} />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button onClick={() => setModal(null)} style={{ padding: '0.5rem 1.25rem', borderRadius: '8px', background: 'none', border: '1px solid #30363d', color: '#8b949e', cursor: 'pointer' }}>取消</button>
            <button onClick={save} disabled={saving || !form.categoryName || !form.amount}
              style={{ padding: '0.5rem 1.25rem', borderRadius: '8px', background: 'rgba(248,81,73,0.15)', border: '1px solid rgba(248,81,73,0.3)', color: '#f85149', cursor: 'pointer', opacity: saving ? 0.6 : 1 }}>
              {saving ? '儲存中...' : '儲存'}
            </button>
          </div>
        </div>
      </Modal>

      {/* 分類管理 Modal */}
      <Modal open={modal === 'category'} title="管理支出分類" onClose={() => setModal(null)} size="sm">
        <div className="flex gap-2 mb-4">
          <input value={catForm.name} onChange={e => setCatForm({ name: e.target.value })}
            placeholder="新分類名稱" style={{ ...S.input, flex: 1 }}
            onKeyDown={e => e.key === 'Enter' && addCategory()}
            onFocus={e => e.currentTarget.style.borderColor = '#388bfd'}
            onBlur={e => e.currentTarget.style.borderColor = '#30363d'} />
          <button onClick={addCategory} style={{ padding: '0.5rem 1rem', borderRadius: '8px', background: 'rgba(56,139,253,0.15)', border: '1px solid rgba(56,139,253,0.3)', color: '#58a6ff', cursor: 'pointer', whiteSpace: 'nowrap' }}>新增</button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {categories.map(cat => (
            <div key={cat.id} className="flex items-center justify-between px-3 py-2 rounded-lg"
              style={{ background: '#0d1117', border: '1px solid #21262d' }}>
              <span style={{ color: '#c9d1d9', fontSize: '14px' }}>{cat.name}</span>
              {cat.isDefault !== 'true'
                ? <button onClick={() => removeCategory(cat.id)} style={{ color: '#f85149', background: 'none', border: 'none', cursor: 'pointer', fontSize: '13px' }}>刪除</button>
                : <span style={{ fontSize: '11px', color: '#484f58' }}>預設</span>}
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}

function StatCard({ label, value, color, sub }) {
  return (
    <div style={{ background: '#161b22', border: '1px solid #21262d', borderRadius: '12px', padding: '16px 20px' }}>
      <p style={{ fontSize: '12px', color: '#6e7681', marginBottom: '4px' }}>{label}</p>
      <p style={{ fontSize: '22px', fontWeight: 700, color, margin: 0 }}>{value}</p>
      {sub && <p style={{ fontSize: '11px', color: '#484f58', marginTop: '2px' }}>{sub}</p>}
    </div>
  );
}
