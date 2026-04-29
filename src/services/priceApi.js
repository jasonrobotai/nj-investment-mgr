/**
 * 報價 API 服務
 *
 * 優先順序：
 *   1. Google Apps Script（需在設定頁面填入 URL）→ 即時報價，支援台股＋外幣
 *   2. TWSE OpenAPI（上市，免設定）→ 前一交易日收盤價
 *   3. TPEx OpenAPI（上櫃，免設定）→ 前一交易日收盤價
 *
 * 台股代碼自動識別（4-6 位數字，可有尾碼字母，或含 .TW/.TWO 後綴）
 */

// ── 常數 ─────────────────────────────────────────────────────────────────────
const PROXY           = 'https://api.codetabs.com/v1/proxy?quest=';
const TWSE_URL        = 'https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL';
const TPEX_URL        = 'https://www.tpex.org.tw/openapi/v1/tpex_mainboard_quotes';
const LIST_CACHE_TTL  = 5 * 60 * 1000;   // 5 分鐘（整份列表）
const PRICE_CACHE_TTL = 60 * 1000;       // 60 秒（單筆報價）
const FETCH_TIMEOUT   = 15_000;

export const LS_APPS_SCRIPT_KEY = 'ims_price_api_url';

// ── 快取 ─────────────────────────────────────────────────────────────────────
const listCaches = {
  twse: { data: null, ts: 0 },
  tpex: { data: null, ts: 0 },
};
const priceCache = new Map();   // sym → { data, ts }

// ── 工具 ─────────────────────────────────────────────────────────────────────
const sleep = ms => new Promise(r => setTimeout(r, ms));

/**
 * 判斷是否為台股代碼，並回傳純代號（去掉 .TW/.TWO 後綴）
 * e.g. "2454" → "2454", "2454.TW" → "2454", "00631L" → "00631L", "AAPL" → null
 */
function parseTWCode(raw) {
  const sym      = raw.trim().toUpperCase();
  const stripped = sym.replace(/\.(TW|TWO)$/, '');
  return /^\d{4,6}[A-Z]?$/.test(stripped) ? stripped : null;
}

// ── Apps Script（即時，支援所有市場） ────────────────────────────────────────

/** 呼叫 Apps Script 查詢一個完整代號（e.g. "2454.TW", "AAPL"） */
async function callAppsScript(symbol) {
  const url = localStorage.getItem(LS_APPS_SCRIPT_KEY);
  if (!url) {
    console.warn('[priceApi] Apps Script URL 未設定，請至設定頁面填入');
    return null;
  }
  const fullUrl = `${url}?symbol=${encodeURIComponent(symbol)}`;
  console.log(`[priceApi] 呼叫 Apps Script: ${fullUrl}`);
  try {
    const resp = await fetch(fullUrl, { signal: AbortSignal.timeout(FETCH_TIMEOUT) });
    console.log(`[priceApi] Apps Script HTTP ${resp.status}`);
    const data = await resp.json();
    console.log(`[priceApi] Apps Script 回傳:`, data);
    if (!data?.price || data?.error) {
      console.warn(`[priceApi] Apps Script 無有效價格 (${symbol}):`, data);
      return null;
    }
    return data;
  } catch (e) {
    console.error(`[priceApi] Apps Script 呼叫失敗 (${symbol}):`, e.message);
    return null;
  }
}

/**
 * 查詢任意代號：
 *  market 參數優先；沒有時才用 symbol 格式自動識別
 *  market: 'TW' = 台股上市, 'TWO' = 台股上櫃, 'US' = 美股/外幣, null = 自動
 */
async function fetchViaAppsScript(rawSym, market = null) {
  if (!localStorage.getItem(LS_APPS_SCRIPT_KEY)) return null;

  const code = rawSym.replace(/\.(TW|TWO)$/i, '').trim();

  if (market === 'TW') return callAppsScript(`${code}.TW`);
  if (market === 'TWO') return callAppsScript(`${code}.TWO`);
  if (market === 'US') return callAppsScript(rawSym);

  // 自動：台股數字代號補後綴
  const twCode = parseTWCode(rawSym);
  if (twCode) {
    return (await callAppsScript(`${twCode}.TW`))
        || (await callAppsScript(`${twCode}.TWO`));
  }
  return callAppsScript(rawSym);
}

/**
 * 從分類名稱推斷市場
 * '台股'、'TW' → 'TW'；'美股'、'US' → 'US'；其餘 null（自動）
 */
export function guessMarket(categoryName = '') {
  const n = categoryName;
  if (/台|TW/i.test(n)) return 'TW';
  if (/美|US|USD/i.test(n)) return 'US';
  return null;
}

// ── TWSE / TPEx（前一交易日收盤，台股備援） ──────────────────────────────────
async function fetchList(url, cache) {
  if (cache.data && Date.now() - cache.ts < LIST_CACHE_TTL) return cache.data;
  const resp = await fetch(PROXY + encodeURIComponent(url), {
    signal: AbortSignal.timeout(FETCH_TIMEOUT),
  });
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  const data = await resp.json();
  cache.data = data;
  cache.ts   = Date.now();
  return data;
}

async function fetchTWFallback(code) {
  // 上市 TWSE
  try {
    const list = await fetchList(TWSE_URL, listCaches.twse);
    const item = list.find(s => s.Code === code);
    if (item?.ClosingPrice && item.ClosingPrice !== '--') {
      return {
        price:    parseFloat(item.ClosingPrice),
        currency: 'TWD',
        name:     item.Name || code,
        symbol:   code + '.TW',
        stale:    true,   // 標記為前日收盤
      };
    }
  } catch {}

  // 上櫃 TPEx
  try {
    const list = await fetchList(TPEX_URL, listCaches.tpex);
    const item = list.find(s => s.SecuritiesCompanyCode === code);
    if (item?.Close && item.Close !== '--') {
      return {
        price:    parseFloat(item.Close),
        currency: 'TWD',
        name:     item.CompanyName || code,
        symbol:   code + '.TWO',
        stale:    true,
      };
    }
  } catch {}

  return null;
}

// ── 公開 API ──────────────────────────────────────────────────────────────────

/**
 * 抓取單一股票報價（帶快取）
 *
 * @param {string} raw     - 股票代號（e.g. "2454", "AAPL"）
 * @param {string|null} market - 'TW' | 'TWO' | 'US' | null（null = 自動識別）
 * @returns {Promise<{ price, currency, name, symbol, stale? } | null>}
 */
export async function fetchPrice(raw, market = null) {
  if (!raw) return null;
  const sym = raw.trim();
  const cacheKey = market ? `${sym}__${market}` : sym;

  const cached = priceCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < PRICE_CACHE_TTL) return cached.data;

  let result = null;
  const twCode = parseTWCode(sym);

  // 1) 嘗試 Apps Script（即時）
  result = await fetchViaAppsScript(sym, market);

  // 2) Apps Script 未設定或失敗 → 台股 fallback（前日收盤）
  if (!result && (market === 'TW' || market === 'TWO' || (!market && twCode))) {
    result = await fetchTWFallback(twCode || sym.replace(/\.(TW|TWO)$/i, ''));
    if (result) console.warn(`[priceApi] ${sym} 使用前日收盤價，建議設定 Apps Script`);
  }

  if (!result) console.warn(`[priceApi] ${sym} 報價查詢失敗`);

  if (result) priceCache.set(cacheKey, { data: result, ts: Date.now() });
  return result;
}

/**
 * 批次抓取多個報價
 * @param {string[]} symbols
 * @param {Record<string, string>} hints - { [symbol]: 'TW'|'TWO'|'US' }（分類名稱推斷）
 */
export async function fetchPrices(symbols, hints = {}) {
  const map = {};
  for (const sym of symbols) {
    const result = await fetchPrice(sym, hints[sym] || null);
    if (result) map[sym] = result;
    await sleep(200);
  }
  return map;
}
