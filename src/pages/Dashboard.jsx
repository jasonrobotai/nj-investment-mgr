import { useMemo, useState, useRef, useEffect } from 'react';
import { format } from 'date-fns';
import {
  PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  LineChart, Line,
} from 'recharts';
import { useApp } from '../context/AppContext';
import { calcLoanMonthly, calcPaidMonths } from '../utils/loanCalc';
import { fetchPrices, guessMarket } from '../services/priceApi';

const COLORS = ['#388bfd','#3fb950','#d2a679','#8b5cf6','#f85149','#58a6ff','#e3b341','#79c0ff','#ffa657','#ff7b72'];

const DEFAULT_ORDER = ['monthly_overview', 'monthly_charts', 'trend', 'yearly_charts', 'investment_perf'];
const LS_ORDER_KEY  = 'ims_dashboard_order';

function loadOrder() {
  try {
    const s = JSON.parse(localStorage.getItem(LS_ORDER_KEY));
    if (Array.isArray(s) && s.length === DEFAULT_ORDER.length && DEFAULT_ORDER.every(id => s.includes(id))) return s;
  } catch {}
  return DEFAULT_ORDER;
}

export default function Dashboard() {
  const { data } = useApp();
  const [incomeChartType, setIncomeChartType] = useState('pie');
  const [expenseChartType, setExpenseChartType] = useState('pie');
  const [selectedYear, setSelectedYear] = useState(String(new Date().getFullYear()));
  const [editLayout, setEditLayout] = useState(false);
  const [sectionOrder, setSectionOrder] = useState(loadOrder);
  const [prices, setPrices] = useState({});
  const [fetchingPrices, setFetchingPrices] = useState(false);
  const dragSrc = useRef(null);

  function saveOrder(order) {
    setSectionOrder(order);
    localStorage.setItem(LS_ORDER_KEY, JSON.stringify(order));
  }

  function onDragStart(id) { dragSrc.current = id; }
  function onDragOver(e) { e.preventDefault(); }
  function onDrop(targetId) {
    if (!dragSrc.current || dragSrc.current === targetId) return;
    const next = [...sectionOrder];
    const from = next.indexOf(dragSrc.current);
    const to   = next.indexOf(targetId);
    next.splice(from, 1);
    next.splice(to, 0, dragSrc.current);
    saveOrder(next);
    dragSrc.current = null;
  }
  function moveUp(i)   { if (i === 0) return; const o=[...sectionOrder]; [o[i-1],o[i]]=[o[i],o[i-1]]; saveOrder(o); }
  function moveDown(i) { if (i===sectionOrder.length-1) return; const o=[...sectionOrder]; [o[i],o[i+1]]=[o[i+1],o[i]]; saveOrder(o); }

  const income = data.income || [];
  const expense = data.expense || [];
  const loans = (data.loans || []).filter(l => l.status !== '已清償');
  const invCategories = data.investment_categories || [];
  const invTx = data.investment_tx || [];

  const currentMonth = format(new Date(), 'yyyy-MM');

  // ── 月收入統計 ────────────────────────────────────────────────────────────────
  const monthIncome = useMemo(() => income.filter(r => r.date?.startsWith(currentMonth)), [income, currentMonth]);
  const monthIncomeTotal    = useMemo(() => monthIncome.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0), [monthIncome]);
  const monthIncomeTWD      = useMemo(() => monthIncome.filter(r => (r.currency || 'TWD') === 'TWD').reduce((s, r) => s + (parseFloat(r.amount) || 0), 0), [monthIncome]);
  const monthIncomeUSD      = useMemo(() => monthIncome.filter(r => r.currency === 'USD').reduce((s, r) => s + (parseFloat(r.amount) || 0), 0), [monthIncome]);
  const incomePieData = useMemo(() => {
    const map = {};
    monthIncome.forEach(r => { map[r.categoryName] = (map[r.categoryName] || 0) + (parseFloat(r.amount) || 0); });
    return Object.entries(map).map(([name, value]) => ({ name, value }));
  }, [monthIncome]);

  // ── 月支出統計（含貸款自動帶入）─────────────────────────────────────────────
  const monthExpense = useMemo(() => expense.filter(r => r.date?.startsWith(currentMonth)), [expense, currentMonth]);
  const loanAutoTotal      = useMemo(() => loans.reduce((s, l) => s + calcLoanMonthly(l, calcPaidMonths(l.startDate)).total, 0), [loans]);
  const monthExpenseManual = useMemo(() => monthExpense.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0), [monthExpense]);
  const monthExpenseTWD    = useMemo(() => monthExpense.filter(r => (r.currency || 'TWD') === 'TWD').reduce((s, r) => s + (parseFloat(r.amount) || 0), 0), [monthExpense]);
  const monthExpenseUSD    = useMemo(() => monthExpense.filter(r => r.currency === 'USD').reduce((s, r) => s + (parseFloat(r.amount) || 0), 0), [monthExpense]);
  const monthExpenseTotal  = monthExpenseManual + loanAutoTotal;
  const expensePieData = useMemo(() => {
    const map = {};
    monthExpense.forEach(r => { map[r.categoryName] = (map[r.categoryName] || 0) + (parseFloat(r.amount) || 0); });
    if (loanAutoTotal > 0) {
      loans.forEach(l => {
        const m = calcLoanMonthly(l, calcPaidMonths(l.startDate));
        const key = l.repaymentType === '還息不還本' ? '利息費用（還息不還本）' : '利息費用（還本息）';
        map[key] = (map[key] || 0) + m.total;
      });
    }
    return Object.entries(map).map(([name, value]) => ({ name, value }));
  }, [monthExpense, loans, loanAutoTotal]);

  // ── 累計收入（年度）──────────────────────────────────────────────────────────
  const yearIncome = useMemo(() => income.filter(r => r.date?.startsWith(selectedYear)), [income, selectedYear]);
  const yearIncomeTotal = useMemo(() => yearIncome.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0), [yearIncome]);
  const yearIncomePieData = useMemo(() => {
    const map = {};
    yearIncome.forEach(r => { map[r.categoryName] = (map[r.categoryName] || 0) + (parseFloat(r.amount) || 0); });
    return Object.entries(map).map(([name, value]) => ({ name, value }));
  }, [yearIncome]);

  // ── 累計支出（年度）──────────────────────────────────────────────────────────
  const yearExpense = useMemo(() => expense.filter(r => r.date?.startsWith(selectedYear)), [expense, selectedYear]);
  const yearExpenseTotal = useMemo(() => yearExpense.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0), [yearExpense]);
  const yearExpensePieData = useMemo(() => {
    const map = {};
    yearExpense.forEach(r => { map[r.categoryName] = (map[r.categoryName] || 0) + (parseFloat(r.amount) || 0); });
    return Object.entries(map).map(([name, value]) => ({ name, value }));
  }, [yearExpense]);

  // ── 月份趨勢（近12個月）──────────────────────────────────────────────────────
  const trendData = useMemo(() => {
    const months = Array.from({ length: 12 }, (_, i) => {
      const d = new Date();
      d.setMonth(d.getMonth() - (11 - i));
      return format(d, 'yyyy-MM');
    });
    return months.map(m => {
      const inc = income.filter(r => r.date?.startsWith(m)).reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
      const exp = expense.filter(r => r.date?.startsWith(m)).reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
      const loanExp = loans.reduce((s, l) => s + calcLoanMonthly(l, calcPaidMonths(l.startDate)).total, 0);
      return { month: m.slice(5), income: Math.round(inc), expense: Math.round(exp + loanExp) };
    });
  }, [income, expense, loans]);

  // ── 投資績效（當年度）────────────────────────────────────────────────────────
  // 依日期正序逐筆重算移動平均成本，賣出當下取當時 avgCost，確保計算正確
  const invPerf = useMemo(() => {
    return invCategories.map(cat => {
      const txs = [...invTx.filter(t => t.categoryId === cat.id)]
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''));

      const running = {}; // 即時持倉
      let realized = 0;

      txs.forEach(t => {
        const key = t.symbol || t.assetName;
        if (!running[key]) running[key] = { shares: 0, totalCost: 0 };
        const shares = parseFloat(t.shares) || 0;
        const price  = parseFloat(t.price)  || 0;
        const fee    = parseFloat(t.fee)    || 0;

        if (t.txType === '買') {
          running[key].shares    += shares;
          running[key].totalCost += shares * price + fee; // 買入手續費計入成本
        } else if (t.txType === '賣') {
          const avgCost = running[key].shares > 0 ? running[key].totalCost / running[key].shares : 0;
          if (t.date?.startsWith(selectedYear)) {
            realized += (price - avgCost) * shares - fee; // 賣出手續費從損益扣除
          }
          running[key].shares    = Math.max(0, running[key].shares - shares);
          running[key].totalCost = avgCost * running[key].shares; // 剩餘部位成本
        }
      });

      const totalCost = Object.values(running)
        .filter(h => h.shares > 0)
        .reduce((s, h) => s + h.totalCost, 0);

      // 保留持倉明細供未實現損益計算（symbol → {shares, totalCost, currency}）
      const holdings = {};
      Object.entries(running).forEach(([key, h]) => {
        if (h.shares > 0) holdings[key] = h;
      });

      const currency = cat.currency || 'TWD';
      return { name: cat.name, realized: Math.round(realized), totalCost: Math.round(totalCost), holdings, currency };
    }).filter(p => p.realized !== 0 || p.totalCost > 0);
  }, [invCategories, invTx, selectedYear]);

  // 收集所有持倉 symbol，及分類市場提示
  const allHoldingSymbols = useMemo(() => {
    const syms = new Set();
    invPerf.forEach(p => Object.keys(p.holdings).forEach(s => syms.add(s)));
    return [...syms];
  }, [invPerf]);

  // 依分類名稱建立 market hints（台股/美股等）
  const marketHints = useMemo(() => {
    const hints = {};
    invPerf.forEach(p => {
      const m = guessMarket(p.name);
      if (m) Object.keys(p.holdings).forEach(s => { hints[s] = m; });
    });
    return hints;
  }, [invPerf]);

  async function refreshPrices() {
    if (allHoldingSymbols.length === 0) return;
    setFetchingPrices(true);
    try {
      const results = await fetchPrices(allHoldingSymbols, marketHints);
      setPrices(prev => ({ ...prev, ...results }));
    } finally { setFetchingPrices(false); }
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (allHoldingSymbols.length > 0) refreshPrices(); }, [allHoldingSymbols.join(',')]);

  const balance = monthIncomeTotal - monthExpenseTotal;

  // 匯率（localStorage 持久化）
  const [usdRate, setUsdRate] = useState(() => parseFloat(localStorage.getItem('ims_usd_rate') || '32'));
  function handleRateChange(v) {
    const n = parseFloat(v);
    if (!isNaN(n) && n > 0) localStorage.setItem('ims_usd_rate', String(n));
    setUsdRate(isNaN(n) ? 0 : n);
  }
  // 換算後合計
  const totalIncomeTWD  = Math.round(monthIncomeTWD  + monthIncomeUSD  * usdRate);
  const totalExpenseTWD = Math.round(monthExpenseTWD + loanAutoTotal + monthExpenseUSD * usdRate);
  const balanceCombined = totalIncomeTWD - totalExpenseTWD;
  const years = Array.from(new Set([...income, ...expense].map(r => r.date?.slice(0, 4)).filter(Boolean))).sort().reverse();
  if (!years.includes(String(new Date().getFullYear()))) years.unshift(String(new Date().getFullYear()));

  return (
    <div>
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <h1 className="text-xl font-bold" style={{ color: '#e6edf3' }}>儀表板</h1>
        <div className="flex items-center gap-2 flex-wrap">
          <span style={{ fontSize: '12px', color: '#6e7681' }}>年度：</span>
          <select value={selectedYear} onChange={e => setSelectedYear(e.target.value)}
            style={{ padding: '0.4rem 0.6rem', borderRadius: '8px', background: '#161b22', border: '1px solid #30363d', color: '#c9d1d9', fontSize: '13px', outline: 'none' }}>
            {years.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          <button onClick={() => setEditLayout(v => !v)}
            style={{ padding: '0.4rem 0.9rem', borderRadius: '8px', fontSize: '13px', cursor: 'pointer', transition: 'all 0.15s',
              background: editLayout ? 'rgba(56,139,253,0.15)' : '#161b22',
              border: `1px solid ${editLayout ? 'rgba(56,139,253,0.4)' : '#30363d'}`,
              color: editLayout ? '#58a6ff' : '#6e7681' }}>
            {editLayout ? '✓ 完成排序' : '⠿ 調整版面'}
          </button>
        </div>
      </div>
      {editLayout && (
        <div className="mb-4 px-4 py-3 rounded-lg flex items-center gap-2"
          style={{ background: 'rgba(56,139,253,0.08)', border: '1px solid rgba(56,139,253,0.25)', fontSize: '12px', color: '#79c0ff' }}>
          <span>🖱</span>
          <span>拖拉區塊可以重新排列順序，或使用 ↑↓ 按鈕調整</span>
        </div>
      )}

      {/* 動態排序區塊 */}
      {sectionOrder.map((id, i) => {
        const dragProps = editLayout ? {
          draggable: true,
          onDragStart: () => onDragStart(id),
          onDragOver,
          onDrop: () => onDrop(id),
          style: { cursor: 'grab', opacity: 1 },
        } : {};
        const MoveButtons = () => editLayout ? (
          <div className="flex gap-1 ml-2">
            <button onClick={() => moveUp(i)} disabled={i === 0}
              style={{ padding: '1px 6px', borderRadius: '4px', background: '#21262d', border: '1px solid #30363d', color: i === 0 ? '#30363d' : '#8b949e', cursor: i === 0 ? 'default' : 'pointer', fontSize: '11px' }}>↑</button>
            <button onClick={() => moveDown(i)} disabled={i === sectionOrder.length - 1}
              style={{ padding: '1px 6px', borderRadius: '4px', background: '#21262d', border: '1px solid #30363d', color: i === sectionOrder.length-1 ? '#30363d' : '#8b949e', cursor: i === sectionOrder.length-1 ? 'default' : 'pointer', fontSize: '11px' }}>↓</button>
          </div>
        ) : null;
        const DragHandle = () => editLayout ? (
          <span style={{ color: '#484f58', marginRight: '8px', fontSize: '16px', lineHeight: 1, cursor: 'grab' }}>⠿</span>
        ) : null;

        if (id === 'monthly_overview') return (
          <div key={id} className="mb-8" {...dragProps}>
            {editLayout && (
              <div className="flex items-center mb-2">
                <DragHandle /><span style={{ fontSize: '11px', color: '#6e7681' }}>本月概覽</span><MoveButtons />
              </div>
            )}
            {/* 收入 / 支出：台幣 + 美金並列 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* 收入 */}
              <DualCurrencyCard label={`${currentMonth} 收入`}
                twd={Math.round(monthIncomeTWD)} usd={monthIncomeUSD} color="#3fb950" />
              {/* 支出 */}
              <DualCurrencyCard label={`${currentMonth} 支出`}
                twd={Math.round(monthExpenseTWD + loanAutoTotal)} usd={monthExpenseUSD}
                color="#f85149"
                sub={loanAutoTotal > 0 ? `含貸款 TWD ${Math.round(loanAutoTotal).toLocaleString()}` : null} />
              {/* 匯率換算 */}
              <div style={{ background: '#161b22', border: '1px solid #21262d', borderRadius: '12px', padding: '16px 20px' }}>
                <p style={{ fontSize: '11px', color: '#6e7681', marginBottom: '8px' }}>USD 匯率換算</p>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '10px' }}>
                  <span style={{ fontSize: '12px', color: '#8b949e', whiteSpace: 'nowrap' }}>1 USD =</span>
                  <input type="number" value={usdRate} onChange={e => handleRateChange(e.target.value)}
                    style={{ width: '70px', padding: '4px 8px', borderRadius: '6px', background: '#0d1117', border: '1px solid #30363d', color: '#e6edf3', fontSize: '14px', fontWeight: 700, outline: 'none', textAlign: 'center' }}
                    onFocus={e => e.currentTarget.style.borderColor = '#388bfd'}
                    onBlur={e => e.currentTarget.style.borderColor = '#30363d'} />
                  <span style={{ fontSize: '12px', color: '#8b949e' }}>TWD</span>
                </div>
                <div style={{ fontSize: '11px', color: '#6e7681', lineHeight: 1.8 }}>
                  <div>
                    <span>美金收入</span>
                    <span style={{ color: '#e6edf3', margin: '0 4px' }}>USD {monthIncomeUSD.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</span>
                    <span>→</span>
                    <span style={{ color: '#3fb950', fontWeight: 600, marginLeft: '4px' }}>TWD {Math.round(monthIncomeUSD * usdRate).toLocaleString()}</span>
                  </div>
                  <div>
                    <span>美金支出</span>
                    <span style={{ color: '#e6edf3', margin: '0 4px' }}>USD {monthExpenseUSD.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</span>
                    <span>→</span>
                    <span style={{ color: '#f85149', fontWeight: 600, marginLeft: '4px' }}>TWD {Math.round(monthExpenseUSD * usdRate).toLocaleString()}</span>
                  </div>
                </div>
              </div>
              {/* 換算後結餘 */}
              <div style={{ background: '#161b22', border: `1px solid ${balanceCombined >= 0 ? 'rgba(63,185,80,0.3)' : 'rgba(248,81,73,0.3)'}`, borderRadius: '12px', padding: '16px 20px' }}>
                <p style={{ fontSize: '11px', color: '#6e7681', marginBottom: '4px' }}>換算後結餘</p>
                <p style={{ fontSize: '20px', fontWeight: 700, color: balanceCombined >= 0 ? '#3fb950' : '#f85149', margin: 0 }}>
                  {balanceCombined >= 0 ? '+' : ''}TWD {Math.abs(balanceCombined).toLocaleString()}
                </p>
                <p style={{ fontSize: '11px', color: '#484f58', marginTop: '4px' }}>美金已按 {usdRate} 折算</p>
              </div>
            </div>
          </div>
        );

        if (id === 'monthly_charts') return (
          <div key={id} className="mb-8" {...dragProps}>
            {editLayout && (
              <div className="flex items-center mb-2">
                <DragHandle /><span style={{ fontSize: '11px', color: '#6e7681' }}>本月收入 & 支出</span><MoveButtons />
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <ChartCard title={`${currentMonth} 收入分佈`} chartType={incomeChartType} setChartType={setIncomeChartType}>
                <ChartContent type={incomeChartType} pieData={incomePieData} trendData={trendData} trendKey="income" trendColor="#3fb950" />
              </ChartCard>
              <ChartCard title={`${currentMonth} 支出分佈`} chartType={expenseChartType} setChartType={setExpenseChartType}>
                <ChartContent type={expenseChartType} pieData={expensePieData} trendData={trendData} trendKey="expense" trendColor="#f85149" />
              </ChartCard>
            </div>
          </div>
        );

        if (id === 'trend') return (
          <div key={id} className="mb-8" {...dragProps}
            style={{ background: '#161b22', border: '1px solid #21262d', borderRadius: '12px', padding: '20px', ...(dragProps.style || {}) }}>
            <div className="flex items-center mb-4">
              {editLayout && <DragHandle />}
              <h2 className="text-sm font-semibold" style={{ color: '#e6edf3' }}>近 12 個月收支趨勢</h2>
              {editLayout && <MoveButtons />}
            </div>
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={trendData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#21262d" />
                <XAxis dataKey="month" tick={{ fill: '#6e7681', fontSize: 11 }} />
                <YAxis tick={{ fill: '#6e7681', fontSize: 11 }} tickFormatter={v => `${(v/1000).toFixed(0)}k`} />
                <Tooltip formatter={(v, n) => [`NT$ ${v.toLocaleString()}`, n === 'income' ? '收入' : '支出']}
                  contentStyle={{ background: '#161b22', border: '1px solid #30363d', borderRadius: '8px', color: '#c9d1d9' }} />
                <Legend formatter={v => v === 'income' ? '收入' : '支出'} wrapperStyle={{ color: '#6e7681', fontSize: 12 }} />
                <Bar dataKey="income" fill="#3fb950" radius={[3, 3, 0, 0]} opacity={0.85} />
                <Bar dataKey="expense" fill="#f85149" radius={[3, 3, 0, 0]} opacity={0.85} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        );

        if (id === 'yearly_charts') return (
          <div key={id} className="mb-8" {...dragProps}>
            {editLayout && (
              <div className="flex items-center mb-2">
                <DragHandle /><span style={{ fontSize: '11px', color: '#6e7681' }}>年度累計收支</span><MoveButtons />
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <ChartCard title={`${selectedYear} 累計收入分佈`}>
                <ChartContent type="pie" pieData={yearIncomePieData} />
              </ChartCard>
              <ChartCard title={`${selectedYear} 累計支出分佈`}>
                <ChartContent type="pie" pieData={yearExpensePieData} />
              </ChartCard>
            </div>
          </div>
        );

        if (id === 'investment_perf') return (
          (invPerf.length > 0 || editLayout) ? (
            <div key={id} className="mb-8" {...dragProps}
              style={{ background: '#161b22', border: '1px solid #21262d', borderRadius: '12px', padding: '20px', ...(dragProps.style || {}) }}>
              <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                <div className="flex items-center">
                  {editLayout && <DragHandle />}
                  <h2 className="text-sm font-semibold" style={{ color: '#e6edf3' }}>{selectedYear} 投資績效</h2>
                  {editLayout && <MoveButtons />}
                </div>
                {allHoldingSymbols.length > 0 && (
                  <button onClick={refreshPrices} disabled={fetchingPrices}
                    style={{ padding: '0.35rem 0.8rem', borderRadius: '8px', background: 'rgba(210,166,121,0.12)', border: '1px solid rgba(210,166,121,0.3)', color: '#d2a679', cursor: 'pointer', fontSize: '12px', opacity: fetchingPrices ? 0.6 : 1 }}>
                    {fetchingPrices ? '抓取中...' : '↻ 更新報價'}
                  </button>
                )}
              </div>
              {invPerf.length === 0 ? (
                <p style={{ color: '#484f58', fontSize: '13px' }}>尚無投資交易記錄</p>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead><tr>
                      {['分類', '已實現損益', '未實現損益', '持倉成本', '投報率'].map(h => (
                        <th key={h} style={{ color: '#6e7681', padding: '0.6rem 1rem', fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', textAlign: h === '分類' ? 'left' : 'right', background: '#0d1117', borderBottom: '1px solid #21262d' }}>{h}</th>
                      ))}
                    </tr></thead>
                    <tbody>
                      {invPerf.map(p => {
                        // 計算未實現損益（需有報價）
                        let unrealized = 0;
                        let hasPrices = false;
                        let hasStale = false;
                        Object.entries(p.holdings).forEach(([sym, h]) => {
                          const pd = prices[sym];
                          const mkt = pd?.price;
                          if (!mkt) return;
                          hasPrices = true;
                          if (pd?.stale) hasStale = true;
                          const avgCost = h.shares > 0 ? h.totalCost / h.shares : 0;
                          unrealized += (mkt - avgCost) * h.shares;
                        });
                        unrealized = Math.round(unrealized);

                        const roi = p.totalCost > 0 ? (p.realized / p.totalCost * 100) : 0;
                        const cr = p.realized > 0 ? '#3fb950' : p.realized < 0 ? '#f85149' : '#8b949e';
                        const cu = unrealized > 0 ? '#3fb950' : unrealized < 0 ? '#f85149' : '#8b949e';
                        const cur = p.currency || 'TWD';
                        const fmtAmt = (n) => `${cur} ${Math.abs(n).toLocaleString()}`;
                        return (
                          <tr key={p.name}>
                            <td style={{ color: '#c9d1d9', padding: '0.75rem 1rem', borderBottom: '1px solid #21262d', fontSize: '0.875rem' }}>{p.name}</td>
                            <td style={{ padding: '0.75rem 1rem', borderBottom: '1px solid #21262d', textAlign: 'right', fontWeight: 600, color: cr }}>
                              {p.realized >= 0 ? '+' : '-'}{fmtAmt(p.realized)}
                            </td>
                            <td style={{ padding: '0.75rem 1rem', borderBottom: '1px solid #21262d', textAlign: 'right', fontWeight: 600, color: hasPrices ? cu : '#484f58' }}>
                              {hasPrices ? (
                                <div>
                                  <div>{unrealized >= 0 ? '+' : '-'}{fmtAmt(unrealized)}</div>
                                  {hasStale && <div style={{ fontSize: '10px', color: '#e3b341', fontWeight: 400 }}>⚠ 前日收盤價</div>}
                                </div>
                              ) : <span style={{ fontSize: '11px' }}>— 需更新報價</span>}
                            </td>
                            <td style={{ color: '#8b949e', padding: '0.75rem 1rem', borderBottom: '1px solid #21262d', textAlign: 'right', fontSize: '0.875rem' }}>{fmtAmt(p.totalCost)}</td>
                            <td style={{ padding: '0.75rem 1rem', borderBottom: '1px solid #21262d', textAlign: 'right', color: cr, fontWeight: 600, fontSize: '0.875rem' }}>
                              {roi >= 0 ? '+' : ''}{roi.toFixed(2)}%
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : null
        );

        return null;
      })}
    </div>
  );
}

// ── 共用子元件 ────────────────────────────────────────────────────────────────
function DualCurrencyCard({ label, twd, usd, color, sub }) {
  return (
    <div style={{ background: '#161b22', border: '1px solid #21262d', borderRadius: '12px', padding: '16px 20px' }}>
      <p style={{ fontSize: '11px', color: '#6e7681', marginBottom: '10px' }}>{label}</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
          <span style={{ fontSize: '11px', color: '#484f58', minWidth: '32px' }}>TWD</span>
          <span style={{ fontSize: '18px', fontWeight: 700, color }}>{twd.toLocaleString()}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px' }}>
          <span style={{ fontSize: '11px', color: '#484f58', minWidth: '32px' }}>USD</span>
          <span style={{ fontSize: '18px', fontWeight: 700, color }}>{usd.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}</span>
        </div>
      </div>
      {sub && <p style={{ fontSize: '11px', color: '#484f58', marginTop: '6px' }}>{sub}</p>}
    </div>
  );
}

function SummaryCard({ label, value, color, sub }) {
  return (
    <div style={{ background: '#161b22', border: '1px solid #21262d', borderRadius: '12px', padding: '16px 20px' }}>
      <p style={{ fontSize: '11px', color: '#6e7681', marginBottom: '4px' }}>{label}</p>
      <p style={{ fontSize: '20px', fontWeight: 700, color, margin: 0 }}>{value}</p>
      {sub && <p style={{ fontSize: '11px', color: '#484f58', marginTop: '2px' }}>{sub}</p>}
    </div>
  );
}

function ChartCard({ title, chartType, setChartType, children }) {
  return (
    <div style={{ background: '#161b22', border: '1px solid #21262d', borderRadius: '12px', padding: '20px' }}>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-semibold" style={{ color: '#e6edf3' }}>{title}</h2>
        {setChartType && (
          <div className="flex gap-1">
            {['pie', 'bar'].map(t => (
              <button key={t} onClick={() => setChartType(t)}
                style={{ padding: '2px 10px', borderRadius: '6px', fontSize: '11px', cursor: 'pointer', border: '1px solid', transition: 'all 0.15s',
                  background: chartType === t ? 'rgba(56,139,253,0.15)' : 'transparent',
                  borderColor: chartType === t ? 'rgba(56,139,253,0.4)' : '#30363d',
                  color: chartType === t ? '#58a6ff' : '#6e7681' }}>
                {t === 'pie' ? '圓餅' : '長條'}
              </button>
            ))}
          </div>
        )}
      </div>
      {children}
    </div>
  );
}

function ChartContent({ type, pieData, trendData, trendKey, trendColor = '#388bfd' }) {
  if (!pieData || pieData.length === 0) {
    return <div style={{ height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#484f58', fontSize: 13 }}>尚無資料</div>;
  }
  if (type === 'bar' && trendData) {
    return (
      <ResponsiveContainer width="100%" height={200}>
        <BarChart data={trendData} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#21262d" />
          <XAxis dataKey="month" tick={{ fill: '#6e7681', fontSize: 11 }} />
          <YAxis tick={{ fill: '#6e7681', fontSize: 11 }} tickFormatter={v => `${(v/1000).toFixed(0)}k`} />
          <Tooltip formatter={v => [`NT$ ${v.toLocaleString()}`]} contentStyle={{ background: '#161b22', border: '1px solid #30363d', borderRadius: '8px', color: '#c9d1d9' }} />
          <Bar dataKey={trendKey} fill={trendColor} radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    );
  }
  return (
    <ResponsiveContainer width="100%" height={200}>
      <PieChart>
        <Pie data={pieData} cx="50%" cy="50%" innerRadius={45} outerRadius={75} paddingAngle={2} dataKey="value">
          {pieData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
        </Pie>
        <Tooltip formatter={v => [`NT$ ${v.toLocaleString()}`]} contentStyle={{ background: '#161b22', border: '1px solid #30363d', borderRadius: '8px', color: '#c9d1d9' }} />
        <Legend wrapperStyle={{ fontSize: 11, color: '#8b949e' }} />
      </PieChart>
    </ResponsiveContainer>
  );
}
