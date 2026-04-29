import { useState } from 'react';
import { LS_APPS_SCRIPT_KEY } from '../services/priceApi';

const LS_IMS  = 'ims_spreadsheet_id';
const LS_REAL = 'ims_realestate_id';

// ── 通用試算表 ID 欄位 ────────────────────────────────────────────────────────
function SheetIdField({ title, description, lsKey }) {
  const [val, setVal] = useState(localStorage.getItem(lsKey) || '');
  const [saved, setSaved] = useState(false);

  function save() {
    const trimmed = val.trim();
    if (trimmed) localStorage.setItem(lsKey, trimmed);
    else localStorage.removeItem(lsKey);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div style={{ background: '#161b22', border: '1px solid #30363d', borderRadius: '12px', padding: '24px', maxWidth: '620px', marginBottom: '16px' }}>
      <h2 className="text-sm font-semibold mb-1" style={{ color: '#e6edf3' }}>{title}</h2>
      <p className="text-xs mb-4" style={{ color: '#6e7681' }}>
        {description}<br />
        <code style={{ color: '#58a6ff', background: '#0d1117', padding: '1px 4px', borderRadius: '4px' }}>
          https://docs.google.com/spreadsheets/d/<strong>[ID 在這裡]</strong>/edit
        </code>
      </p>
      <div className="flex gap-3">
        <input
          value={val}
          onChange={e => setVal(e.target.value)}
          placeholder="貼上試算表 ID..."
          className="flex-1 px-3 py-2 rounded-lg text-sm"
          style={{ background: '#0d1117', border: '1px solid #30363d', color: '#e6edf3', outline: 'none' }}
          onFocus={e => e.currentTarget.style.borderColor = '#388bfd'}
          onBlur={e => e.currentTarget.style.borderColor = '#30363d'}
        />
        <button onClick={save}
          className="px-4 py-2 rounded-lg text-sm font-medium transition-all"
          style={{ background: saved ? 'rgba(35,134,54,0.2)' : 'rgba(56,139,253,0.15)', border: `1px solid ${saved ? 'rgba(35,134,54,0.4)' : 'rgba(56,139,253,0.3)'}`, color: saved ? '#3fb950' : '#58a6ff', cursor: 'pointer' }}>
          {saved ? '已儲存 ✓' : '儲存'}
        </button>
      </div>
    </div>
  );
}

// ── Apps Script 報價 API 欄位 ─────────────────────────────────────────────────
function AppsScriptField() {
  const [val, setVal] = useState(localStorage.getItem(LS_APPS_SCRIPT_KEY) || '');
  const [saved, setSaved] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState('');

  function save() {
    const trimmed = val.trim();
    if (trimmed) localStorage.setItem(LS_APPS_SCRIPT_KEY, trimmed);
    else localStorage.removeItem(LS_APPS_SCRIPT_KEY);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  async function test() {
    const url = val.trim();
    if (!url) { setTestResult('請先輸入 API 網址'); return; }
    setTesting(true);
    setTestResult('');
    try {
      const resp = await fetch(`${url}?symbol=AAPL`, { signal: AbortSignal.timeout(10000) });
      const data = await resp.json();
      if (data?.price) {
        setTestResult(`✓ 連線成功！AAPL = ${data.currency} ${data.price}`);
      } else {
        setTestResult(`⚠ 回傳資料異常：${JSON.stringify(data).slice(0, 80)}`);
      }
    } catch (e) {
      setTestResult(`✗ 連線失敗：${e.message}`);
    }
    setTesting(false);
  }

  return (
    <div style={{ background: '#161b22', border: '1px solid #30363d', borderRadius: '12px', padding: '24px', maxWidth: '620px', marginBottom: '16px' }}>
      <div className="flex items-center gap-2 mb-1">
        <h2 className="text-sm font-semibold" style={{ color: '#e6edf3' }}>外幣股票報價 API（Google Apps Script）</h2>
        <span style={{ background: 'rgba(56,139,253,0.15)', border: '1px solid rgba(56,139,253,0.3)', color: '#58a6ff', fontSize: '10px', padding: '1px 6px', borderRadius: '4px' }}>選填</span>
      </div>

      <div style={{ background: '#0d1117', border: '1px solid #21262d', borderRadius: '8px', padding: '14px', marginBottom: '14px', fontSize: '12px', color: '#8b949e', lineHeight: '1.7' }}>
        <p style={{ color: '#e6edf3', fontWeight: 600, marginBottom: '6px' }}>📌 設定步驟（一次性，免費）</p>
        <ol style={{ paddingLeft: '16px', margin: 0 }}>
          <li>開啟 <a href="https://script.google.com" target="_blank" rel="noopener noreferrer" style={{ color: '#58a6ff' }}>script.google.com</a>，新增專案</li>
          <li>將下方程式碼貼入，取代 <code style={{ color: '#d2a8ff' }}>Code.gs</code> 內容，儲存</li>
          <li>點「部署」→「新增部署」→ 選「網頁應用程式」</li>
          <li>執行身分：<strong>我</strong>；存取對象：<strong>所有人</strong>（包含匿名）</li>
          <li>複製部署後的 URL，貼到下面欄位</li>
        </ol>
        <details style={{ marginTop: '10px' }}>
          <summary style={{ cursor: 'pointer', color: '#58a6ff', userSelect: 'none' }}>展開 Apps Script 程式碼</summary>
          <pre style={{ marginTop: '8px', background: '#161b22', border: '1px solid #30363d', borderRadius: '6px', padding: '10px', overflowX: 'auto', fontSize: '11px', color: '#e6edf3', whiteSpace: 'pre' }}>
{`function doGet(e) {
  var symbol = (e.parameter.symbol || '').trim();
  if (!symbol) return out({ error: 'missing symbol' });

  var isTW = /^\\d{4,6}[A-Za-z]?$/.test(symbol);
  var result = null;

  if (isTW) {
    result = tryFetch(symbol + '.TW')
          || tryFetch(symbol + '.TWO');
  } else {
    result = tryFetch(symbol);
  }

  return out(result || { error: 'not found', symbol: symbol });
}

function tryFetch(sym) {
  try {
    var url = 'https://query2.finance.yahoo.com/v8'
            + '/finance/chart/' + sym
            + '?interval=1d&range=1d';
    var resp = UrlFetchApp.fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      muteHttpExceptions: true
    });
    if (resp.getResponseCode() !== 200) return null;
    var data = JSON.parse(resp.getContentText());
    var meta = data.chart.result[0].meta;
    var price = meta.regularMarketPrice
             || meta.previousClose;
    if (!price) return null;
    return {
      price: price,
      currency: meta.currency || 'USD',
      name: meta.longName || meta.shortName || sym,
      symbol: sym
    };
  } catch(err) { return null; }
}

function out(data) {
  return ContentService
    .createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}`}
          </pre>
        </details>
      </div>

      <div className="flex gap-3 mb-2">
        <input
          value={val}
          onChange={e => { setVal(e.target.value); setTestResult(''); }}
          placeholder="https://script.google.com/macros/s/xxx/exec"
          className="flex-1 px-3 py-2 rounded-lg text-xs"
          style={{ background: '#0d1117', border: '1px solid #30363d', color: '#e6edf3', outline: 'none' }}
          onFocus={e => e.currentTarget.style.borderColor = '#388bfd'}
          onBlur={e => e.currentTarget.style.borderColor = '#30363d'}
        />
        <button onClick={test} disabled={testing}
          className="px-4 py-2 rounded-lg text-sm font-medium"
          style={{ background: 'rgba(187,128,9,0.15)', border: '1px solid rgba(187,128,9,0.3)', color: '#e3b341', cursor: testing ? 'wait' : 'pointer', minWidth: '60px' }}>
          {testing ? '⋯' : '測試'}
        </button>
        <button onClick={save}
          className="px-4 py-2 rounded-lg text-sm font-medium"
          style={{ background: saved ? 'rgba(35,134,54,0.2)' : 'rgba(56,139,253,0.15)', border: `1px solid ${saved ? 'rgba(35,134,54,0.4)' : 'rgba(56,139,253,0.3)'}`, color: saved ? '#3fb950' : '#58a6ff', cursor: 'pointer' }}>
          {saved ? '已儲存 ✓' : '儲存'}
        </button>
      </div>
      {testResult && (
        <p style={{ fontSize: '12px', color: testResult.startsWith('✓') ? '#3fb950' : testResult.startsWith('⚠') ? '#e3b341' : '#f85149', margin: 0 }}>
          {testResult}
        </p>
      )}
      <p style={{ fontSize: '11px', color: '#6e7681', marginTop: '8px', marginBottom: 0 }}>
        台股（數字代號）直接使用台灣交易所 API，無需設定此欄位。
      </p>
    </div>
  );
}

// ── 主頁面 ────────────────────────────────────────────────────────────────────
export default function Settings() {
  return (
    <div>
      <h1 className="text-xl font-bold mb-6" style={{ color: '#e6edf3' }}>系統設定</h1>

      <SheetIdField
        title="盈佳投資管理系統 — 試算表 ID"
        description="本系統的 Google Sheets 資料庫 ID："
        lsKey={LS_IMS}
      />

      <SheetIdField
        title="不動產管理系統 — 試算表 ID"
        description="贏家甄選不動產管理系統的試算表 ID（用於貸款管理選擇抵押物件）："
        lsKey={LS_REAL}
      />

      <AppsScriptField />
    </div>
  );
}
