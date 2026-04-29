import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { v4 as uuid } from 'uuid';
import { format } from 'date-fns';
import { useApp } from '../context/AppContext';
import Modal from '../components/Common/Modal';
import { fetchPrices, guessMarket } from '../services/priceApi';

const S = {
  th: { color: '#6e7681', padding: '0.65rem 1rem', fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', textAlign: 'left', background: '#0d1117', borderBottom: '1px solid #21262d' },
  td: { color: '#c9d1d9', padding: '0.75rem 1rem', borderBottom: '1px solid #21262d', fontSize: '0.875rem' },
  label: { fontSize: '0.75rem', fontWeight: 600, color: '#6e7681', marginBottom: '0.375rem', display: 'block' },
  input: { width: '100%', padding: '0.5rem 0.75rem', borderRadius: '8px', fontSize: '0.875rem', background: '#0d1117', border: '1px solid #30363d', color: '#e6edf3', outline: 'none' },
};

const EMPTY_TX = { txType: '買', symbol: '', assetName: '', currency: 'TWD', price: '', shares: '', fee: '', date: format(new Date(), 'yyyy-MM-dd'), notes: '' };
const EMPTY_CAT = { name: '', priceType: 'auto', ticker: '', currency: 'TWD' };

const DEFAULT_CATEGORIES = [
  { name: '股票（美股）', priceType: 'auto', ticker: '', currency: 'USD' },
  { name: '股票（台股）', priceType: 'auto', ticker: '', currency: 'TWD' },
  { name: '基金', priceType: 'manual', ticker: '', currency: 'TWD' },
  { name: '黃金', priceType: 'auto', ticker: 'GC=F', currency: 'USD' },
  { name: '定存（美金）', priceType: 'manual', ticker: '', currency: 'USD' },
  { name: '定存（台幣）', priceType: 'manual', ticker: '', currency: 'TWD' },
  { name: '保險', priceType: 'manual', ticker: '', currency: 'TWD' },
];

export default function Investments() {
  const { data, addRecord, editRecord, removeRecord, SHEETS } = useApp();
  const [activeTab, setActiveTab] = useState(null);
  const [modal, setModal] = useState(null);
  const [txForm, setTxForm] = useState(EMPTY_TX);
  const [editId, setEditId] = useState(null);
  const [catForm, setCatForm] = useState(EMPTY_CAT);
  const [editCatId, setEditCatId] = useState(null);
  const [saving, setSaving] = useState(false);
  const catFormRef = useRef(null);
  const [prices, setPrices] = useState({}); // symbol -> { price, currency }
  const [fetchingPrices, setFetchingPrices] = useState(false);
  const [dateRange, setDateRange] = useState({ from: `${new Date().getFullYear()}-01-01`, to: format(new Date(), 'yyyy-MM-dd') });

  const categories = data.investment_categories || [];
  const allTx = data.investment_tx || [];

  const currentCat = activeTab ? categories.find(c => c.id === activeTab) : categories[0];

  const catTx = useMemo(() =>
    allTx.filter(t => t.categoryId === currentCat?.id)
      .sort((a, b) => b.date.localeCompare(a.date))
  , [allTx, currentCat]);

  // 計算持有股數與平均成本（依日期正序處理，賣出後同步更新剩餘成本）
  const holdings = useMemo(() => {
    const map = {};
    const sorted = [...catTx].sort((a, b) => a.date.localeCompare(b.date));
    sorted.forEach(t => {
      const s = t.symbol || t.assetName;
      if (!map[s]) map[s] = { symbol: t.symbol, assetName: t.assetName, currency: t.currency, shares: 0, totalCost: 0 };
      const shares = parseFloat(t.shares) || 0;
      const price = parseFloat(t.price) || 0;
      if (t.txType === '買') {
        map[s].shares += shares;
        map[s].totalCost += shares * price;
      } else if (t.txType === '賣') {
        const avgCost = map[s].shares > 0 ? map[s].totalCost / map[s].shares : 0;
        map[s].shares = Math.max(0, map[s].shares - shares);
        map[s].totalCost = avgCost * map[s].shares; // 賣出後剩餘成本
      }
    });
    return map;
  }, [catTx]);

  // 計算已實現損益（依日期正序重跑，在每筆賣出當下取當時的平均成本）
  const realizedPnL = useMemo(() => {
    const sorted = [...catTx].sort((a, b) => a.date.localeCompare(b.date));
    const running = {}; // 追蹤每個標的的即時成本
    let total = 0;
    sorted.forEach(t => {
      const s = t.symbol || t.assetName;
      if (!running[s]) running[s] = { shares: 0, totalCost: 0 };
      const shares = parseFloat(t.shares) || 0;
      const price = parseFloat(t.price) || 0;
      const fee = parseFloat(t.fee) || 0;
      if (t.txType === '買') {
        running[s].shares += shares;
        running[s].totalCost += shares * price + fee; // 買入手續費計入成本
      } else if (t.txType === '賣') {
        const avgCost = running[s].shares > 0 ? running[s].totalCost / running[s].shares : 0;
        if (t.date >= dateRange.from && t.date <= dateRange.to) {
          total += (price - avgCost) * shares - fee; // 賣出手續費從獲利扣除
        }
        running[s].shares = Math.max(0, running[s].shares - shares);
        running[s].totalCost = avgCost * running[s].shares;
      }
    });
    return Math.round(total);
  }, [catTx, dateRange]);

  // 計算未實現損益
  const unrealizedPnL = useMemo(() => {
    let total = 0;
    Object.entries(holdings).forEach(([key, h]) => {
      if (h.shares <= 0) return;
      const marketPrice = prices[h.symbol]?.price;
      if (!marketPrice) return;
      const avgCost = h.totalCost / h.shares;
      total += (marketPrice - avgCost) * h.shares;
    });
    return Math.round(total);
  }, [holdings, prices]);

  const symbolKey = useMemo(() =>
    Object.values(holdings)
      .filter(h => h.shares > 0 && h.symbol)
      .map(h => h.symbol)
      .sort()
      .join(',')
  , [holdings]);

  async function refreshPrices() {
    const symbols = symbolKey ? symbolKey.split(',') : [];
    if (symbols.length === 0) return;
    setFetchingPrices(true);
    try {
      // 用分類名稱判斷市場（台股/美股）
      const market = guessMarket(currentCat?.name);
      const hints = market ? Object.fromEntries(symbols.map(s => [s, market])) : {};
      const results = await fetchPrices(symbols, hints);
      setPrices(prev => ({ ...prev, ...results }));
    } finally { setFetchingPrices(false); }
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (symbolKey) refreshPrices(); }, [symbolKey]);

  function openAddTx() {
    setTxForm({ ...EMPTY_TX, categoryId: currentCat?.id, categoryName: currentCat?.name, currency: currentCat?.currency || 'TWD' });
    setEditId(null); setModal('tx');
  }

  function openEditTx(tx) {
    setTxForm({ ...tx }); setEditId(tx.id); setModal('tx');
  }

  async function saveTx() {
    if (!txForm.price || !txForm.shares || !txForm.date) return;
    setSaving(true);
    try {
      const record = { ...txForm, price: String(parseFloat(txForm.price)), shares: String(parseFloat(txForm.shares)) };
      if (editId) {
        await editRecord(SHEETS.INVESTMENT_TX, editId, record);
      } else {
        await addRecord(SHEETS.INVESTMENT_TX, { ...record, id: uuid(), categoryId: currentCat.id, categoryName: currentCat.name, createdAt: new Date().toISOString() });
      }
      setModal(null);
    } finally { setSaving(false); }
  }

  async function removeTx(id) {
    if (!confirm('確認刪除此交易記錄？')) return;
    await removeRecord(SHEETS.INVESTMENT_TX, id);
  }

  async function saveCategory() {
    if (!catForm.name.trim()) return;
    setSaving(true);
    try {
      if (editCatId) {
        await editRecord(SHEETS.INVESTMENT_CATEGORIES, editCatId, {
          name: catForm.name.trim(), priceType: catForm.priceType,
          ticker: catForm.ticker, currency: catForm.currency,
        });
        setCatForm(EMPTY_CAT); setEditCatId(null); // 編輯完→回到新增模式，modal 留著
      } else {
        await addRecord(SHEETS.INVESTMENT_CATEGORIES, {
          id: uuid(), name: catForm.name.trim(), sortOrder: String(categories.length),
          priceType: catForm.priceType, ticker: catForm.ticker, currency: catForm.currency,
          createdAt: new Date().toISOString()
        });
        setCatForm(EMPTY_CAT); setModal(null); // 新增完→關閉 modal
      }
    } catch (e) {
      alert(`儲存失敗：${e?.message || String(e)}`);
    } finally { setSaving(false); }
  }

  function openEditCat(cat) {
    setCatForm({ name: cat.name, priceType: cat.priceType || 'auto', ticker: cat.ticker || '', currency: cat.currency || 'TWD' });
    setEditCatId(cat.id);
    // 捲動到表單區域
    setTimeout(() => catFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
  }

  function cancelEditCat() {
    setCatForm(EMPTY_CAT); setEditCatId(null);
  }

  async function removeCategory(id) {
    if (!confirm('確認刪除此分類？（交易記錄不會被刪除）')) return;
    await removeRecord(SHEETS.INVESTMENT_CATEGORIES, id);
  }

  const pnlColor = (v) => v > 0 ? '#3fb950' : v < 0 ? '#f85149' : '#8b949e';
  const pnlSign = (v) => v > 0 ? '+' : '';

  return (
    <div>
      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <h1 className="text-xl font-bold" style={{ color: '#e6edf3' }}>投資組合</h1>
        <div className="flex gap-2">
          <button onClick={() => setModal('cat')}
            style={{ padding: '0.4rem 0.9rem', borderRadius: '8px', background: '#161b22', border: '1px solid #30363d', color: '#8b949e', cursor: 'pointer', fontSize: '13px' }}>
            管理分類
          </button>
        </div>
      </div>

      {/* 分類 Tabs */}
      {categories.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '48px', color: '#484f58' }}>
          <p className="mb-3">尚無投資分類</p>
          <button onClick={() => setModal('cat')}
            style={{ padding: '0.5rem 1.25rem', borderRadius: '8px', background: 'rgba(56,139,253,0.15)', border: '1px solid rgba(56,139,253,0.3)', color: '#58a6ff', cursor: 'pointer' }}>
            新增分類
          </button>
        </div>
      ) : (
        <>
          <div className="flex gap-1 mb-6 overflow-x-auto pb-1">
            {categories.map(cat => (
              <button key={cat.id}
                onClick={() => setActiveTab(cat.id)}
                style={{
                  padding: '0.5rem 1rem', borderRadius: '8px', fontSize: '13px', fontWeight: 600,
                  whiteSpace: 'nowrap', cursor: 'pointer', transition: 'all 0.15s',
                  background: (activeTab || categories[0]?.id) === cat.id ? 'rgba(56,139,253,0.15)' : 'transparent',
                  border: (activeTab || categories[0]?.id) === cat.id ? '1px solid rgba(56,139,253,0.4)' : '1px solid transparent',
                  color: (activeTab || categories[0]?.id) === cat.id ? '#58a6ff' : '#6e7681',
                }}>
                {cat.name}
              </button>
            ))}
          </div>

          {currentCat && (
            <CategoryView
              cat={currentCat} catTx={catTx} holdings={holdings} prices={prices}
              realizedPnL={realizedPnL} unrealizedPnL={unrealizedPnL}
              dateRange={dateRange} setDateRange={setDateRange}
              fetchingPrices={fetchingPrices} onRefreshPrices={refreshPrices}
              onAddTx={openAddTx} onEditTx={openEditTx} onRemoveTx={removeTx}
              pnlColor={pnlColor} pnlSign={pnlSign} S={S}
            />
          )}
        </>
      )}

      {/* 交易 Modal */}
      <Modal open={modal === 'tx'} title={editId ? '編輯交易' : '新增交易'} onClose={() => setModal(null)}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label style={S.label}>交易類型</label>
            <select value={txForm.txType} onChange={e => setTxForm(f => ({ ...f, txType: e.target.value }))} style={S.input}
              onFocus={e => e.currentTarget.style.borderColor = '#388bfd'}
              onBlur={e => e.currentTarget.style.borderColor = '#30363d'}>
              <option value="買">買入</option>
              <option value="賣">賣出</option>
            </select>
          </div>
          <div>
            <label style={S.label}>幣別</label>
            <select value={txForm.currency} onChange={e => setTxForm(f => ({ ...f, currency: e.target.value }))} style={S.input}
              onFocus={e => e.currentTarget.style.borderColor = '#388bfd'}
              onBlur={e => e.currentTarget.style.borderColor = '#30363d'}>
              <option value="TWD">TWD（台幣）</option>
              <option value="USD">USD（美金）</option>
            </select>
          </div>
          <TxField label="股票代碼（Symbol）" value={txForm.symbol} onChange={v => setTxForm(f => ({ ...f, symbol: v }))} placeholder="例：AAPL, 2330.TW, GC=F" S={S} />
          <TxField label="名稱" value={txForm.assetName} onChange={v => setTxForm(f => ({ ...f, assetName: v }))} placeholder="例：蘋果, 台積電" S={S} />
          <TxField label={`${txForm.txType === '買' ? '買進' : '賣出'}價格`} type="number" value={txForm.price} onChange={v => setTxForm(f => ({ ...f, price: v }))} placeholder="0" S={S} />
          <TxField label="股數 / 單位" type="number" value={txForm.shares} onChange={v => setTxForm(f => ({ ...f, shares: v }))} placeholder="0" S={S} />
          <TxField label="手續費" type="number" value={txForm.fee} onChange={v => setTxForm(f => ({ ...f, fee: v }))} placeholder="0（選填）" S={S} />
          <TxField label="日期" type="date" value={txForm.date} onChange={v => setTxForm(f => ({ ...f, date: v }))} S={S} />
          <div>
            <label style={S.label}>備註</label>
            <input value={txForm.notes} onChange={e => setTxForm(f => ({ ...f, notes: e.target.value }))}
              placeholder="選填" style={S.input}
              onFocus={e => e.currentTarget.style.borderColor = '#388bfd'}
              onBlur={e => e.currentTarget.style.borderColor = '#30363d'} />
          </div>
        </div>
        {txForm.price && txForm.shares && (
          <div className="mt-3 px-3 py-2 rounded-lg" style={{ background: '#0d1117', border: '1px solid #21262d' }}>
            <span style={{ fontSize: '13px', color: '#8b949e' }}>交易金額：</span>
            <span style={{ fontSize: '14px', fontWeight: 600, color: '#e6edf3' }}>
              {txForm.currency} {(parseFloat(txForm.price) * parseFloat(txForm.shares)).toLocaleString()}
            </span>
          </div>
        )}
        <div className="flex justify-end gap-3 pt-4">
          <button onClick={() => setModal(null)} style={{ padding: '0.5rem 1.25rem', borderRadius: '8px', background: 'none', border: '1px solid #30363d', color: '#8b949e', cursor: 'pointer' }}>取消</button>
          <button onClick={saveTx} disabled={saving || !txForm.price || !txForm.shares}
            style={{ padding: '0.5rem 1.25rem', borderRadius: '8px', background: 'rgba(56,139,253,0.15)', border: '1px solid rgba(56,139,253,0.3)', color: '#58a6ff', cursor: 'pointer', opacity: saving ? 0.6 : 1 }}>
            {saving ? '儲存中...' : '儲存'}
          </button>
        </div>
      </Modal>

      {/* 分類管理 Modal */}
      <Modal open={modal === 'cat'} title="管理投資分類" onClose={() => { setModal(null); cancelEditCat(); }}>
        <div ref={catFormRef} className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4 p-4 rounded-lg"
          style={{ background: '#0d1117', border: `1px solid ${editCatId ? 'rgba(56,139,253,0.4)' : '#21262d'}` }}>
          <div className="md:col-span-2" style={{ fontSize: '11px', fontWeight: 600, color: editCatId ? '#58a6ff' : '#484f58', marginBottom: '-4px' }}>
            {editCatId ? '✏ 編輯分類' : '＋ 新增分類'}
          </div>
          <TxField label="分類名稱" value={catForm.name} onChange={v => setCatForm(f => ({ ...f, name: v }))} placeholder="例：ETF" S={S} />
          <div>
            <label style={S.label}>報價方式</label>
            <select value={catForm.priceType} onChange={e => setCatForm(f => ({ ...f, priceType: e.target.value }))} style={S.input}
              onFocus={e => e.currentTarget.style.borderColor = '#388bfd'}
              onBlur={e => e.currentTarget.style.borderColor = '#30363d'}>
              <option value="auto">自動（Yahoo Finance）</option>
              <option value="manual">手動輸入</option>
            </select>
          </div>
          <TxField label="預設代碼（選填）" value={catForm.ticker} onChange={v => setCatForm(f => ({ ...f, ticker: v }))} placeholder="例：GC=F" S={S} />
          <div>
            <label style={S.label}>幣別</label>
            <select value={catForm.currency} onChange={e => setCatForm(f => ({ ...f, currency: e.target.value }))} style={S.input}
              onFocus={e => e.currentTarget.style.borderColor = '#388bfd'}
              onBlur={e => e.currentTarget.style.borderColor = '#30363d'}>
              <option value="TWD">TWD</option>
              <option value="USD">USD</option>
            </select>
          </div>
          <div className="md:col-span-2 flex justify-end gap-2">
            {editCatId && (
              <button onClick={cancelEditCat}
                style={{ padding: '0.5rem 1.25rem', borderRadius: '8px', background: 'none', border: '1px solid #30363d', color: '#8b949e', cursor: 'pointer' }}>
                取消
              </button>
            )}
            <button onClick={saveCategory} disabled={!catForm.name.trim() || saving}
              style={{ padding: '0.5rem 1.25rem', borderRadius: '8px', background: 'rgba(56,139,253,0.15)', border: '1px solid rgba(56,139,253,0.3)', color: '#58a6ff', cursor: 'pointer', opacity: (!catForm.name.trim() || saving) ? 0.5 : 1 }}>
              {saving ? '儲存中...' : editCatId ? '儲存修改' : '新增分類'}
            </button>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {categories.map(cat => (
            <div key={cat.id} className="flex items-center justify-between px-3 py-2 rounded-lg"
              style={{ background: editCatId === cat.id ? 'rgba(56,139,253,0.08)' : '#0d1117', border: `1px solid ${editCatId === cat.id ? 'rgba(56,139,253,0.3)' : '#21262d'}` }}>
              <div>
                <span style={{ color: '#c9d1d9', fontSize: '14px', fontWeight: 600 }}>{cat.name}</span>
                <span style={{ fontSize: '11px', color: '#484f58', marginLeft: '8px' }}>{cat.currency} · {cat.priceType === 'auto' ? '自動報價' : '手動'}</span>
                {cat.ticker && <span style={{ fontSize: '11px', color: '#484f58', marginLeft: '6px' }}>· {cat.ticker}</span>}
              </div>
              <div className="flex gap-3">
                <button onClick={() => openEditCat(cat)}
                  style={{ color: '#58a6ff', background: 'none', border: 'none', cursor: 'pointer', fontSize: '13px' }}>編輯</button>
                <button onClick={() => removeCategory(cat.id)}
                  style={{ color: '#f85149', background: 'none', border: 'none', cursor: 'pointer', fontSize: '13px' }}>刪除</button>
              </div>
            </div>
          ))}
        </div>
      </Modal>
    </div>
  );
}

// ── 分類視圖子元件 ─────────────────────────────────────────────────────────────
function CategoryView({ cat, catTx, holdings, prices, realizedPnL, unrealizedPnL, dateRange, setDateRange, fetchingPrices, onRefreshPrices, onAddTx, onEditTx, onRemoveTx, pnlColor, pnlSign, S }) {
  const cur = cat.currency || 'TWD';
  const fmtAmt = (n) => `${pnlSign(n)}${cur} ${Math.abs(Math.round(n)).toLocaleString()}`;
  const totalCost = Object.values(holdings).reduce((s, h) => h.shares > 0 ? s + h.totalCost : s, 0);
  const marketValue = Object.entries(holdings).reduce((s, [, h]) => {
    if (h.shares <= 0) return s;
    const p = prices[h.symbol]?.price;
    return p ? s + p * h.shares : s + (h.totalCost);
  }, 0);

  return (
    <div>
      {/* 統計卡 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
        <StatCard label="已實現損益" value={fmtAmt(realizedPnL)} color={pnlColor(realizedPnL)} sub={`${dateRange.from} ~ ${dateRange.to}`} />
        <StatCard label="未實現損益" value={fmtAmt(unrealizedPnL)} color={pnlColor(unrealizedPnL)} />
        <StatCard label="持倉成本" value={`${cur} ${Math.round(totalCost).toLocaleString()}`} color="#e6edf3" />
        <StatCard label="市場估值" value={`${cur} ${Math.round(marketValue).toLocaleString()}`} color="#58a6ff" />
      </div>

      {/* 時間區間 + 操作 */}
      <div className="flex flex-wrap gap-2 items-center mb-4">
        <span style={{ fontSize: '12px', color: '#6e7681' }}>已實現損益區間：</span>
        <input type="date" value={dateRange.from} onChange={e => setDateRange(r => ({ ...r, from: e.target.value }))}
          style={{ padding: '0.35rem 0.6rem', borderRadius: '6px', background: '#161b22', border: '1px solid #30363d', color: '#c9d1d9', fontSize: '13px', outline: 'none' }} />
        <span style={{ color: '#484f58' }}>—</span>
        <input type="date" value={dateRange.to} onChange={e => setDateRange(r => ({ ...r, to: e.target.value }))}
          style={{ padding: '0.35rem 0.6rem', borderRadius: '6px', background: '#161b22', border: '1px solid #30363d', color: '#c9d1d9', fontSize: '13px', outline: 'none' }} />
        <div className="flex gap-2 ml-auto">
          {cat.priceType === 'auto' && (
            <button onClick={onRefreshPrices} disabled={fetchingPrices}
              style={{ padding: '0.4rem 0.9rem', borderRadius: '8px', background: 'rgba(210,166,121,0.12)', border: '1px solid rgba(210,166,121,0.3)', color: '#d2a679', cursor: 'pointer', fontSize: '13px' }}>
              {fetchingPrices ? '抓取中...' : '↻ 更新報價'}
            </button>
          )}
          <button onClick={onAddTx}
            style={{ padding: '0.4rem 0.9rem', borderRadius: '8px', background: 'rgba(56,139,253,0.15)', border: '1px solid rgba(56,139,253,0.3)', color: '#58a6ff', cursor: 'pointer', fontSize: '13px' }}>
            + 新增交易
          </button>
        </div>
      </div>

      {/* 持倉摘要 */}
      {Object.keys(holdings).filter(k => holdings[k].shares > 0).length > 0 && (
        <div className="mb-5">
          <h3 className="text-xs font-semibold mb-2" style={{ color: '#6e7681' }}>持倉摘要</h3>
          <div style={{ background: '#161b22', border: '1px solid #21262d', borderRadius: '12px', overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={S.th}>標的</th>
                <th style={{ ...S.th, textAlign: 'right' }}>持有</th>
                <th style={{ ...S.th, textAlign: 'right' }}>平均成本</th>
                <th style={{ ...S.th, textAlign: 'right' }}>現貨價</th>
                <th style={{ ...S.th, textAlign: 'right' }}>未實現損益</th>
                <th style={{ ...S.th, textAlign: 'right' }}>投報率</th>
              </tr></thead>
              <tbody>
                {Object.entries(holdings).filter(([, h]) => h.shares > 0).map(([key, h]) => {
                  const avgCost = h.shares > 0 ? h.totalCost / h.shares : 0;
                  const mktPrice = prices[h.symbol]?.price;
                  const unrealized = mktPrice ? (mktPrice - avgCost) * h.shares : null;
                  const roi = mktPrice && avgCost ? ((mktPrice - avgCost) / avgCost * 100) : null;
                  return (
                    <tr key={key}
                      onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.02)'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                      <td style={S.td}>
                        <div style={{ fontWeight: 600 }}>{h.assetName || key}</div>
                        {h.symbol && <div style={{ fontSize: '11px', color: '#6e7681' }}>{h.symbol}</div>}
                      </td>
                      <td style={{ ...S.td, textAlign: 'right' }}>{h.shares.toLocaleString()}</td>
                      <td style={{ ...S.td, textAlign: 'right', color: '#8b949e' }}>{h.currency} {Math.round(avgCost).toLocaleString()}</td>
                      <td style={{ ...S.td, textAlign: 'right' }}>
                        {mktPrice ? <span style={{ color: '#e6edf3' }}>{h.currency} {mktPrice.toLocaleString()}</span>
                          : <span style={{ color: '#484f58', fontSize: '12px' }}>—</span>}
                      </td>
                      <td style={{ ...S.td, textAlign: 'right' }}>
                        {unrealized !== null
                          ? <span style={{ color: pnlColor(unrealized), fontWeight: 600 }}>{pnlSign(unrealized)}{h.currency || cur} {Math.abs(Math.round(unrealized)).toLocaleString()}</span>
                          : <span style={{ color: '#484f58' }}>—</span>}
                      </td>
                      <td style={{ ...S.td, textAlign: 'right' }}>
                        {roi !== null
                          ? <span style={{ color: pnlColor(roi) }}>{pnlSign(roi)}{roi.toFixed(2)}%</span>
                          : <span style={{ color: '#484f58' }}>—</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 交易記錄 */}
      <h3 className="text-xs font-semibold mb-2" style={{ color: '#6e7681' }}>交易記錄</h3>
      <div style={{ background: '#161b22', border: '1px solid #21262d', borderRadius: '12px', overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={S.th}>日期</th>
              <th style={S.th}>類型</th>
              <th style={S.th}>標的</th>
              <th style={{ ...S.th, textAlign: 'right' }}>價格</th>
              <th style={{ ...S.th, textAlign: 'right' }}>股數</th>
              <th style={{ ...S.th, textAlign: 'right' }}>手續費</th>
              <th style={{ ...S.th, textAlign: 'right' }}>金額</th>
              <th style={S.th}></th>
            </tr></thead>
            <tbody>
              {catTx.length === 0
                ? <tr><td colSpan={8} style={{ ...S.td, textAlign: 'center', color: '#484f58' }}>尚無交易記錄</td></tr>
                : catTx.map(tx => {
                  const isBuy = tx.txType === '買';
                  return (
                    <tr key={tx.id}
                      onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.02)'}
                      onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                      <td style={{ ...S.td, color: '#8b949e', whiteSpace: 'nowrap' }}>{tx.date}</td>
                      <td style={S.td}>
                        <span style={{ background: isBuy ? 'rgba(35,134,54,0.12)' : 'rgba(248,81,73,0.1)', color: isBuy ? '#3fb950' : '#f85149', fontSize: '11px', padding: '2px 8px', borderRadius: '20px' }}>
                          {tx.txType === '買' ? '買入' : '賣出'}
                        </span>
                      </td>
                      <td style={S.td}>
                        <div>{tx.assetName || tx.symbol || '—'}</div>
                        {tx.symbol && tx.assetName && <div style={{ fontSize: '11px', color: '#6e7681' }}>{tx.symbol}</div>}
                      </td>
                      <td style={{ ...S.td, textAlign: 'right' }}>{tx.currency} {parseFloat(tx.price || 0).toLocaleString()}</td>
                      <td style={{ ...S.td, textAlign: 'right' }}>{parseFloat(tx.shares || 0).toLocaleString()}</td>
                      <td style={{ ...S.td, textAlign: 'right', color: '#8b949e' }}>
                        {parseFloat(tx.fee) > 0 ? parseFloat(tx.fee).toLocaleString() : <span style={{ color: '#484f58' }}>—</span>}
                      </td>
                      <td style={{ ...S.td, textAlign: 'right', fontWeight: 600, color: isBuy ? '#f85149' : '#3fb950' }}>
                        {isBuy ? '-' : '+'}{tx.currency} {Math.round(parseFloat(tx.price) * parseFloat(tx.shares)).toLocaleString()}
                      </td>
                      <td style={{ ...S.td, textAlign: 'right' }}>
                        <button onClick={() => onEditTx(tx)} style={{ color: '#58a6ff', background: 'none', border: 'none', cursor: 'pointer', fontSize: '12px', marginRight: '8px' }}>編輯</button>
                        <button onClick={() => onRemoveTx(tx.id)} style={{ color: '#f85149', background: 'none', border: 'none', cursor: 'pointer', fontSize: '12px' }}>刪除</button>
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

function StatCard({ label, value, color, sub }) {
  return (
    <div style={{ background: '#161b22', border: '1px solid #21262d', borderRadius: '12px', padding: '14px 16px' }}>
      <p style={{ fontSize: '11px', color: '#6e7681', marginBottom: '4px' }}>{label}</p>
      <p style={{ fontSize: '18px', fontWeight: 700, color, margin: 0 }}>{value}</p>
      {sub && <p style={{ fontSize: '10px', color: '#484f58', marginTop: '2px' }}>{sub}</p>}
    </div>
  );
}

function TxField({ label, type = 'text', value, onChange, placeholder, S }) {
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
