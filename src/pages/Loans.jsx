import { useState, useMemo } from 'react';
import { v4 as uuid } from 'uuid';
import { format, parseISO, addMonths, isValid } from 'date-fns';
import { useApp } from '../context/AppContext';
import Modal from '../components/Common/Modal';
import { calcLoanMonthly, generateAmortizationSchedule, calcPaidMonths } from '../utils/loanCalc';
import { fetchRealEstateProperties, getRealEstateId } from '../services/realEstateApi';

const S = {
  th: { color: '#6e7681', padding: '0.65rem 1rem', fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', textAlign: 'left', background: '#0d1117', borderBottom: '1px solid #21262d' },
  td: { color: '#c9d1d9', padding: '0.75rem 1rem', borderBottom: '1px solid #21262d', fontSize: '0.875rem' },
  label: { fontSize: '0.75rem', fontWeight: 600, color: '#6e7681', marginBottom: '0.375rem', display: 'block' },
  input: { width: '100%', padding: '0.5rem 0.75rem', borderRadius: '8px', fontSize: '0.875rem', background: '#0d1117', border: '1px solid #30363d', color: '#e6edf3', outline: 'none' },
};

const EMPTY_LOAN = {
  name: '', bank: '', principal: '', interestRate: '',
  termMonths: '', startDate: format(new Date(), 'yyyy-MM-dd'),
  repaymentType: '還本息', loanMethod: '等額本息',
  propertyRef: '', status: '還款中', settledDate: '', notes: '',
};

export default function Loans() {
  const { data, addRecord, editRecord, removeRecord, SHEETS } = useApp();
  const [modal, setModal] = useState(null); // null | 'add' | 'edit' | 'detail' | 'rate'
  const [form, setForm] = useState(EMPTY_LOAN);
  const [editId, setEditId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [selectedLoan, setSelectedLoan] = useState(null);
  const [rateForm, setRateForm] = useState({ rate: '', effectiveDate: format(new Date(), 'yyyy-MM-dd'), notes: '' });
  const [showSettled, setShowSettled] = useState(false);
  const [properties, setProperties] = useState([]);
  const [loadingProps, setLoadingProps] = useState(false);
  const hasRealEstateId = !!getRealEstateId();

  const loans = data.loans || [];
  const rateHistory = data.loan_rate_history || [];

  const filtered = useMemo(() =>
    loans.filter(l => showSettled ? true : l.status !== '已清償')
      .sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''))
  , [loans, showSettled]);

  async function loadProperties() {
    if (!hasRealEstateId || properties.length > 0) return;
    setLoadingProps(true);
    try {
      const list = await fetchRealEstateProperties();
      setProperties(list);
    } finally { setLoadingProps(false); }
  }

  function openAdd() { setForm({ ...EMPTY_LOAN }); setEditId(null); setModal('add'); loadProperties(); }
  function openEdit(loan) { setForm({ ...EMPTY_LOAN, ...loan }); setEditId(loan.id); setModal('edit'); loadProperties(); }
  function openDetail(loan) { setSelectedLoan(loan); setModal('detail'); }

  async function save() {
    if (!form.name || !form.principal || !form.interestRate || !form.termMonths || !form.propertyRef) return;
    setSaving(true);
    try {
      const record = { ...form, principal: String(parseFloat(form.principal)), interestRate: String(parseFloat(form.interestRate)), termMonths: String(parseInt(form.termMonths)) };
      if (editId) {
        await editRecord(SHEETS.LOANS, editId, record);
      } else {
        await addRecord(SHEETS.LOANS, { ...record, id: uuid(), createdAt: new Date().toISOString() });
      }
      setModal(null);
    } finally { setSaving(false); }
  }

  async function settle(loan) {
    if (!confirm(`確認將「${loan.name}」標記為已清償？`)) return;
    await editRecord(SHEETS.LOANS, loan.id, { status: '已清償', settledDate: format(new Date(), 'yyyy-MM-dd') });
  }

  async function remove(id) {
    if (!confirm('確認刪除此貸款？')) return;
    await removeRecord(SHEETS.LOANS, id);
  }

  async function saveRate() {
    if (!rateForm.rate || !selectedLoan) return;
    setSaving(true);
    try {
      // 記錄利率異動歷史
      await addRecord(SHEETS.LOAN_RATE_HISTORY, {
        id: uuid(), loanId: selectedLoan.id, rate: rateForm.rate,
        effectiveDate: rateForm.effectiveDate, notes: rateForm.notes, createdAt: new Date().toISOString()
      });
      // 更新貸款利率
      await editRecord(SHEETS.LOANS, selectedLoan.id, { interestRate: rateForm.rate });
      setModal('detail');
      setSelectedLoan(prev => ({ ...prev, interestRate: rateForm.rate }));
    } finally { setSaving(false); }
  }

  // 統計（含浮動利率）
  const totalPrincipal = filtered.filter(l => l.status !== '已清償').reduce((s, l) => s + (parseFloat(l.principal) || 0), 0);
  const totalMonthly = filtered.filter(l => l.status !== '已清償').reduce((s, l) => {
    const paid = calcPaidMonths(l.startDate);
    const lrh = rateHistory.filter(r => r.loanId === l.id);
    return s + calcLoanMonthly(l, paid, lrh).total;
  }, 0);

  return (
    <div>
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <h1 className="text-xl font-bold" style={{ color: '#e6edf3' }}>貸款管理</h1>
        <div className="flex gap-2 flex-wrap items-center">
          <label className="flex items-center gap-2 text-sm cursor-pointer" style={{ color: '#6e7681' }}>
            <input type="checkbox" checked={showSettled} onChange={e => setShowSettled(e.target.checked)} />
            顯示已清償
          </label>
          <button onClick={openAdd}
            className="px-4 py-2 rounded-lg text-sm font-medium"
            style={{ background: 'rgba(56,139,253,0.15)', border: '1px solid rgba(56,139,253,0.3)', color: '#58a6ff', cursor: 'pointer' }}>
            + 新增貸款
          </button>
        </div>
      </div>

      {/* 統計卡 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <StatCard label="貸款總餘額" value={`NT$ ${totalPrincipal.toLocaleString()}`} color="#f85149" />
        <StatCard label="本月合計應還" value={`NT$ ${totalMonthly.toLocaleString()}`} color="#d2a679" />
        <StatCard label="貸款筆數" value={`${filtered.filter(l => l.status !== '已清償').length} 筆`} color="#58a6ff" />
      </div>

      {/* 貸款列表 */}
      <div style={{ background: '#161b22', border: '1px solid #21262d', borderRadius: '12px', overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={S.th}>貸款名稱</th>
                <th style={S.th}>銀行</th>
                <th style={S.th}>類型</th>
                <th style={{ ...S.th, textAlign: 'right' }}>貸款金額</th>
                <th style={{ ...S.th, textAlign: 'right' }}>年利率</th>
                <th style={{ ...S.th, textAlign: 'right' }}>本月應還</th>
                <th style={S.th}>狀態</th>
                <th style={S.th}></th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={8} style={{ ...S.td, textAlign: 'center', color: '#484f58' }}>尚無貸款記錄</td></tr>
              ) : filtered.map(loan => {
                const paid = calcPaidMonths(loan.startDate);
                const lrh = rateHistory.filter(r => r.loanId === loan.id);
                const monthly = calcLoanMonthly(loan, paid, lrh);
                const isSettled = loan.status === '已清償';
                return (
                  <tr key={loan.id}
                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.02)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                    <td style={S.td}>
                      <button onClick={() => openDetail(loan)}
                        style={{ color: '#58a6ff', background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, padding: 0 }}>
                        {loan.name || '未命名'}
                      </button>
                    </td>
                    <td style={{ ...S.td, color: '#8b949e' }}>{loan.bank || '—'}</td>
                    <td style={S.td}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                        <span style={{ background: 'rgba(56,139,253,0.12)', color: '#79c0ff', fontSize: '11px', padding: '1px 6px', borderRadius: '4px', display: 'inline-block' }}>{loan.repaymentType}</span>
                        <span style={{ background: 'rgba(139,148,158,0.1)', color: '#8b949e', fontSize: '11px', padding: '1px 6px', borderRadius: '4px', display: 'inline-block' }}>{loan.loanMethod}</span>
                      </div>
                    </td>
                    <td style={{ ...S.td, textAlign: 'right', fontWeight: 600, color: isSettled ? '#484f58' : '#e6edf3' }}>
                      NT$ {parseFloat(loan.principal || 0).toLocaleString()}
                    </td>
                    <td style={{ ...S.td, textAlign: 'right', color: '#d2a679' }}>{loan.interestRate}%</td>
                    <td style={{ ...S.td, textAlign: 'right' }}>
                      {isSettled ? <span style={{ color: '#484f58' }}>—</span> : (
                        <div>
                          <div style={{ color: '#e6edf3', fontWeight: 600 }}>NT$ {monthly.total.toLocaleString()}</div>
                          <div style={{ fontSize: '11px', color: '#6e7681' }}>本金 {monthly.principal.toLocaleString()} + 息 {monthly.interest.toLocaleString()}</div>
                        </div>
                      )}
                    </td>
                    <td style={S.td}>
                      <span style={{
                        background: isSettled ? 'rgba(56,139,253,0.1)' : 'rgba(35,134,54,0.12)',
                        color: isSettled ? '#58a6ff' : '#3fb950',
                        fontSize: '11px', padding: '2px 8px', borderRadius: '20px'
                      }}>{loan.status}</span>
                    </td>
                    <td style={{ ...S.td, whiteSpace: 'nowrap' }}>
                      <button onClick={() => openEdit(loan)} style={{ color: '#58a6ff', background: 'none', border: 'none', cursor: 'pointer', fontSize: '12px', marginRight: '8px' }}>編輯</button>
                      {!isSettled && <button onClick={() => settle(loan)} style={{ color: '#d2a679', background: 'none', border: 'none', cursor: 'pointer', fontSize: '12px', marginRight: '8px' }}>清償</button>}
                      <button onClick={() => remove(loan.id)} style={{ color: '#f85149', background: 'none', border: 'none', cursor: 'pointer', fontSize: '12px' }}>刪除</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 新增/編輯 Modal */}
      <Modal open={modal === 'add' || modal === 'edit'} title={modal === 'edit' ? '編輯貸款' : '新增貸款'} onClose={() => setModal(null)} size="lg">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="貸款名稱 *" value={form.name} onChange={v => setForm(f => ({ ...f, name: v }))} placeholder="例：房貸A" />
          <Field label="銀行" value={form.bank} onChange={v => setForm(f => ({ ...f, bank: v }))} placeholder="例：台灣銀行" />
          <Field label="貸款金額 (NT$) *" type="number" value={form.principal} onChange={v => setForm(f => ({ ...f, principal: v }))} placeholder="0" />
          <Field label="年利率 (%) *" type="number" value={form.interestRate} onChange={v => setForm(f => ({ ...f, interestRate: v }))} placeholder="例：2.5" />
          <Field label="貸款期數（月）*" type="number" value={form.termMonths} onChange={v => setForm(f => ({ ...f, termMonths: v }))} placeholder="例：240（20年）" />
          <Field label="貸款起始日 *" type="date" value={form.startDate} onChange={v => setForm(f => ({ ...f, startDate: v }))} />
          <div>
            <label style={S.label}>還款類型 *</label>
            <select value={form.repaymentType} onChange={e => setForm(f => ({ ...f, repaymentType: e.target.value }))} style={S.input}
              onFocus={e => e.currentTarget.style.borderColor = '#388bfd'}
              onBlur={e => e.currentTarget.style.borderColor = '#30363d'}>
              <option value="還本息">還本息</option>
              <option value="還息不還本">還息不還本</option>
            </select>
          </div>
          {form.repaymentType === '還本息' && (
            <div>
              <label style={S.label}>還款方式 *</label>
              <select value={form.loanMethod} onChange={e => setForm(f => ({ ...f, loanMethod: e.target.value }))} style={S.input}
                onFocus={e => e.currentTarget.style.borderColor = '#388bfd'}
                onBlur={e => e.currentTarget.style.borderColor = '#30363d'}>
                <option value="等額本息">等額本息（每月還款額固定）</option>
                <option value="等額本金">等額本金（每月本金固定）</option>
              </select>
            </div>
          )}
          <div>
            <label style={S.label}>
              抵押物件 *
              {!hasRealEstateId && (
                <span style={{ color: '#f0883e', fontWeight: 400, marginLeft: '6px' }}>
                  （請先至<a href="/settings" style={{ color: '#58a6ff', textDecoration: 'underline', marginLeft: '2px' }}>系統設定</a>填入不動產管理系統試算表 ID）
                </span>
              )}
            </label>
            {hasRealEstateId ? (
              <select
                value={form.propertyRef}
                onChange={e => setForm(f => ({ ...f, propertyRef: e.target.value }))}
                style={{ ...S.input, color: form.propertyRef ? '#e6edf3' : '#484f58' }}
                onFocus={e => e.currentTarget.style.borderColor = '#388bfd'}
                onBlur={e => e.currentTarget.style.borderColor = '#30363d'}
              >
                <option value="">
                  {loadingProps ? '載入中...' : properties.length === 0 ? '（無物件資料）' : '請選擇物件'}
                </option>
                {properties.map(p => (
                  <option key={p.id} value={p.name}>
                    {p.name}{p.address ? `　${p.address}` : ''}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={form.propertyRef}
                onChange={e => setForm(f => ({ ...f, propertyRef: e.target.value }))}
                placeholder="請輸入物件名稱"
                style={S.input}
                onFocus={e => e.currentTarget.style.borderColor = '#388bfd'}
                onBlur={e => e.currentTarget.style.borderColor = '#30363d'}
              />
            )}
          </div>
          <div className="md:col-span-2">
            <label style={S.label}>備註</label>
            <input value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
              placeholder="選填" style={S.input}
              onFocus={e => e.currentTarget.style.borderColor = '#388bfd'}
              onBlur={e => e.currentTarget.style.borderColor = '#30363d'} />
          </div>
        </div>

        {/* 試算預覽 */}
        {form.principal && form.interestRate && form.termMonths && (
          <div className="mt-4 p-3 rounded-lg" style={{ background: '#0d1117', border: '1px solid #21262d' }}>
            <p className="text-xs font-semibold mb-2" style={{ color: '#6e7681' }}>試算預覽（當期）</p>
            {(() => {
              const m = calcLoanMonthly({ ...form });
              return (
                <div className="flex gap-6 flex-wrap">
                  <span style={{ fontSize: '13px', color: '#c9d1d9' }}>本金 <strong style={{ color: '#e6edf3' }}>NT$ {m.principal.toLocaleString()}</strong></span>
                  <span style={{ fontSize: '13px', color: '#c9d1d9' }}>利息 <strong style={{ color: '#d2a679' }}>NT$ {m.interest.toLocaleString()}</strong></span>
                  <span style={{ fontSize: '13px', color: '#c9d1d9' }}>合計 <strong style={{ color: '#3fb950' }}>NT$ {m.total.toLocaleString()}</strong></span>
                </div>
              );
            })()}
          </div>
        )}

        <div className="flex justify-end gap-3 pt-4">
          <button onClick={() => setModal(null)} style={{ padding: '0.5rem 1.25rem', borderRadius: '8px', background: 'none', border: '1px solid #30363d', color: '#8b949e', cursor: 'pointer' }}>取消</button>
          <button onClick={save} disabled={saving || !form.name || !form.principal || !form.interestRate || !form.termMonths || !form.propertyRef}
            style={{ padding: '0.5rem 1.25rem', borderRadius: '8px', background: 'rgba(56,139,253,0.15)', border: '1px solid rgba(56,139,253,0.3)', color: '#58a6ff', cursor: 'pointer', opacity: saving ? 0.6 : 1 }}>
            {saving ? '儲存中...' : '儲存'}
          </button>
        </div>
      </Modal>

      {/* 貸款詳情 Modal */}
      {selectedLoan && (
        <Modal open={modal === 'detail'} title={`${selectedLoan.name} — 還款詳情`} onClose={() => setModal(null)} size="xl">
          <LoanDetail
            loan={selectedLoan}
            rateHistory={rateHistory.filter(r => r.loanId === selectedLoan.id)}
            onAddRate={async (rateEntry) => {
              setSaving(true);
              try {
                await addRecord(SHEETS.LOAN_RATE_HISTORY, {
                  id: uuid(), loanId: selectedLoan.id,
                  rate: rateEntry.rate, effectiveDate: rateEntry.effectiveDate,
                  notes: rateEntry.notes, createdAt: new Date().toISOString()
                });
                await editRecord(SHEETS.LOANS, selectedLoan.id, { interestRate: rateEntry.rate });
                setSelectedLoan(prev => ({ ...prev, interestRate: rateEntry.rate }));
              } finally { setSaving(false); }
            }}
            onDeleteRate={async (rateId) => {
              if (!confirm('確認刪除此利率記錄？')) return;
              await removeRecord(SHEETS.LOAN_RATE_HISTORY, rateId);
            }}
            saving={saving}
          />
        </Modal>
      )}
    </div>
  );
}

// ── 貸款詳情子元件 ────────────────────────────────────────────────────────────
function LoanDetail({ loan, rateHistory, onAddRate, onDeleteRate, saving }) {
  const [showSchedule, setShowSchedule] = useState(false);
  const [newRate, setNewRate] = useState({ rate: '', effectiveDate: format(new Date(), 'yyyy-MM-dd'), notes: '' });
  const [addingSaving, setAddingSaving] = useState(false);

  const schedule = useMemo(() => generateAmortizationSchedule(loan, rateHistory), [loan, rateHistory]);
  const paidMonths = calcPaidMonths(loan.startDate);
  const totalInterestPaid = schedule.slice(0, paidMonths).reduce((s, r) => s + r.interest, 0);
  const totalPrincipalPaid = schedule.slice(0, paidMonths).reduce((s, r) => s + r.principal, 0);
  const sortedHistory = [...rateHistory].sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate));

  const hasFloating = rateHistory.length > 0;

  const S2 = {
    th:  { color: '#6e7681', padding: '0.5rem 0.75rem', fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', textAlign: 'left', background: '#0d1117', borderBottom: '1px solid #21262d' },
    td:  { color: '#c9d1d9', padding: '0.5rem 0.75rem', borderBottom: '1px solid #21262d', fontSize: '0.8rem' },
    inp: { padding: '0.3rem 0.5rem', borderRadius: '6px', fontSize: '0.8rem', background: '#0d1117', border: '1px solid #30363d', color: '#e6edf3', outline: 'none' },
  };

  async function handleAddRate() {
    if (!newRate.rate) return;
    setAddingSaving(true);
    try {
      await onAddRate({ ...newRate });
      setNewRate({ rate: '', effectiveDate: format(new Date(), 'yyyy-MM-dd'), notes: '' });
    } finally { setAddingSaving(false); }
  }

  return (
    <div>
      {/* 基本資訊 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        {[
          { label: '貸款金額',   value: `NT$ ${parseFloat(loan.principal || 0).toLocaleString()}` },
          { label: '當前年利率', value: `${loan.interestRate}%`, color: '#d2a679' },
          { label: '期限',       value: `${loan.termMonths} 個月` },
          { label: '已還期數',   value: `${paidMonths} / ${loan.termMonths}` },
          { label: '類型',       value: loan.repaymentType },
          { label: '方式',       value: loan.loanMethod || '—' },
          { label: '已還本金',   value: `NT$ ${totalPrincipalPaid.toLocaleString()}` },
          { label: '已付利息',   value: `NT$ ${totalInterestPaid.toLocaleString()}`, color: '#d2a679' },
        ].map(({ label, value, color }) => (
          <div key={label} style={{ background: '#0d1117', border: '1px solid #21262d', borderRadius: '8px', padding: '12px' }}>
            <p style={{ fontSize: '11px', color: '#6e7681', marginBottom: '4px' }}>{label}</p>
            <p style={{ fontSize: '15px', fontWeight: 600, color: color || '#e6edf3', margin: 0 }}>{value}</p>
          </div>
        ))}
      </div>

      {/* ── 利率調整歷史表格 ── */}
      <div className="mb-6">
        <p className="text-xs font-semibold mb-2" style={{ color: '#d2a679' }}>
          📈 利率調整記錄
          {hasFloating && <span style={{ color: '#484f58', fontWeight: 400, marginLeft: '8px' }}>（還款計劃已依各期利率動態計算）</span>}
        </p>
        <div style={{ background: '#0d1117', border: '1px solid #21262d', borderRadius: '8px', overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={S2.th}>生效日</th>
              <th style={S2.th}>年利率</th>
              <th style={S2.th}>備註</th>
              <th style={S2.th}></th>
            </tr></thead>
            <tbody>
              {/* 初始利率（從貸款本體顯示，作為參考基準）*/}
              <tr style={{ background: 'rgba(56,139,253,0.04)' }}>
                <td style={{ ...S2.td, color: '#484f58' }}>{loan.startDate || '—'}</td>
                <td style={{ ...S2.td, color: '#8b949e', fontWeight: 600 }}>
                  {/* 顯示最早的利率（若有歷史則取最早的，否則取原始利率）*/}
                  {sortedHistory.length > 0
                    ? `${parseFloat([...rateHistory].sort((a,b) => a.effectiveDate.localeCompare(b.effectiveDate))[0].rate)}%`
                    : `${loan.interestRate}%`
                  }
                </td>
                <td style={{ ...S2.td, color: '#484f58', fontSize: '11px' }}>貸款起始利率</td>
                <td style={S2.td}></td>
              </tr>

              {/* 歷史調整記錄 */}
              {sortedHistory.map(r => (
                <tr key={r.id} onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.02)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                  <td style={S2.td}>{r.effectiveDate}</td>
                  <td style={{ ...S2.td, color: '#d2a679', fontWeight: 700 }}>{r.rate}%</td>
                  <td style={{ ...S2.td, color: '#6e7681' }}>{r.notes || '—'}</td>
                  <td style={{ ...S2.td, textAlign: 'right' }}>
                    <button onClick={() => onDeleteRate(r.id)}
                      style={{ color: '#f85149', background: 'none', border: 'none', cursor: 'pointer', fontSize: '12px' }}>
                      刪除
                    </button>
                  </td>
                </tr>
              ))}

              {/* 新增列 */}
              <tr style={{ background: 'rgba(210,166,121,0.06)', borderTop: '1px dashed #30363d' }}>
                <td style={{ ...S2.td, paddingTop: '10px', paddingBottom: '10px' }}>
                  <input type="date" value={newRate.effectiveDate}
                    onChange={e => setNewRate(f => ({ ...f, effectiveDate: e.target.value }))}
                    style={{ ...S2.inp, width: '130px' }}
                    onFocus={e => e.currentTarget.style.borderColor = '#d2a679'}
                    onBlur={e => e.currentTarget.style.borderColor = '#30363d'} />
                </td>
                <td style={S2.td}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <input type="number" step="0.01" placeholder="例：2.5" value={newRate.rate}
                      onChange={e => setNewRate(f => ({ ...f, rate: e.target.value }))}
                      style={{ ...S2.inp, width: '80px' }}
                      onFocus={e => e.currentTarget.style.borderColor = '#d2a679'}
                      onBlur={e => e.currentTarget.style.borderColor = '#30363d'} />
                    <span style={{ color: '#6e7681', fontSize: '12px' }}>%</span>
                  </div>
                </td>
                <td style={S2.td}>
                  <input placeholder="備註（如：央行升息）" value={newRate.notes}
                    onChange={e => setNewRate(f => ({ ...f, notes: e.target.value }))}
                    style={{ ...S2.inp, width: '100%' }}
                    onFocus={e => e.currentTarget.style.borderColor = '#d2a679'}
                    onBlur={e => e.currentTarget.style.borderColor = '#30363d'}
                    onKeyDown={e => e.key === 'Enter' && handleAddRate()} />
                </td>
                <td style={{ ...S2.td, textAlign: 'right' }}>
                  <button onClick={handleAddRate} disabled={addingSaving || !newRate.rate}
                    style={{ padding: '4px 12px', borderRadius: '6px', background: 'rgba(210,166,121,0.15)', border: '1px solid rgba(210,166,121,0.3)', color: '#d2a679', cursor: 'pointer', fontSize: '12px', opacity: (!newRate.rate || addingSaving) ? 0.5 : 1 }}>
                    {addingSaving ? '...' : '+ 新增'}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* 還款計劃 */}
      <button onClick={() => setShowSchedule(v => !v)}
        className="text-sm mb-3"
        style={{ color: '#58a6ff', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
        {showSchedule ? '▼ 收起' : '▶ 展開'} 還款計劃表（共 {schedule.length} 期）
      </button>
      {showSchedule && (
        <div style={{ background: '#0d1117', border: '1px solid #21262d', borderRadius: '8px', overflow: 'hidden', maxHeight: '360px', overflowY: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead style={{ position: 'sticky', top: 0 }}>
              <tr>
                <th style={S2.th}>期次</th>
                {loan.startDate && <th style={S2.th}>日期</th>}
                {hasFloating && <th style={{ ...S2.th, textAlign: 'right' }}>利率</th>}
                <th style={{ ...S2.th, textAlign: 'right' }}>本金</th>
                <th style={{ ...S2.th, textAlign: 'right' }}>利息</th>
                <th style={{ ...S2.th, textAlign: 'right' }}>合計</th>
                <th style={{ ...S2.th, textAlign: 'right' }}>剩餘本金</th>
              </tr>
            </thead>
            <tbody>
              {schedule.map((row, i) => {
                const isPaid = i < paidMonths;
                const rateChanged = i > 0 && row.rate !== schedule[i - 1].rate;
                return (
                  <tr key={i} style={{ background: isPaid ? 'rgba(35,134,54,0.05)' : rateChanged ? 'rgba(210,166,121,0.05)' : 'transparent' }}>
                    <td style={{ ...S2.td, color: isPaid ? '#3fb950' : '#6e7681' }}>
                      {row.month}{isPaid ? ' ✓' : ''}
                    </td>
                    {loan.startDate && <td style={{ ...S2.td, color: '#484f58', fontSize: '11px' }}>{row.date || ''}</td>}
                    {hasFloating && (
                      <td style={{ ...S2.td, textAlign: 'right', color: rateChanged ? '#d2a679' : '#484f58', fontSize: '11px', fontWeight: rateChanged ? 700 : 400 }}>
                        {row.rate}%{rateChanged ? ' ↑' : ''}
                      </td>
                    )}
                    <td style={{ ...S2.td, textAlign: 'right' }}>{row.principal.toLocaleString()}</td>
                    <td style={{ ...S2.td, textAlign: 'right', color: '#d2a679' }}>{row.interest.toLocaleString()}</td>
                    <td style={{ ...S2.td, textAlign: 'right', fontWeight: 600 }}>{row.total.toLocaleString()}</td>
                    <td style={{ ...S2.td, textAlign: 'right', color: '#6e7681' }}>{row.remaining.toLocaleString()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, color }) {
  return (
    <div style={{ background: '#161b22', border: '1px solid #21262d', borderRadius: '12px', padding: '16px 20px' }}>
      <p style={{ fontSize: '12px', color: '#6e7681', marginBottom: '6px' }}>{label}</p>
      <p style={{ fontSize: '22px', fontWeight: 700, color, margin: 0 }}>{value}</p>
    </div>
  );
}

function Field({ label, type = 'text', value, onChange, placeholder }) {
  const S = {
    label: { fontSize: '0.75rem', fontWeight: 600, color: '#6e7681', marginBottom: '0.375rem', display: 'block' },
    input: { width: '100%', padding: '0.5rem 0.75rem', borderRadius: '8px', fontSize: '0.875rem', background: '#0d1117', border: '1px solid #30363d', color: '#e6edf3', outline: 'none' },
  };
  return (
    <div>
      <label style={S.label}>{label}</label>
      <input type={type} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
        style={S.input}
        onFocus={e => e.currentTarget.style.borderColor = '#388bfd'}
        onBlur={e => e.currentTarget.style.borderColor = '#30363d'} />
    </div>
  );
}
