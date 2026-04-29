import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { readSheet, appendRow, updateRow, deleteRow } from '../services/sheets';
import { useAuth } from './AuthContext';
import { v4 as uuid } from 'uuid';

export const SHEETS = {
  INCOME:                'income',
  EXPENSE:               'expense',
  INCOME_CATEGORIES:     'income_categories',
  EXPENSE_CATEGORIES:    'expense_categories',
  LOANS:                 'loans',
  LOAN_RATE_HISTORY:     'loan_rate_history',
  INVESTMENT_CATEGORIES: 'investment_categories',
  INVESTMENT_TX:         'investment_tx',
  ACTIVITY_LOG:          'activity_log',
};

// 預設收入分類
export const DEFAULT_INCOME_CATEGORIES = [
  '薪資所得', '分紅/獎金', '房租收入', '利息收入', '投資資本利得收入', '其他'
];

// 預設支出分類
export const DEFAULT_EXPENSE_CATEGORIES = [
  '生活費用', '房租費用', '利息費用（還本息）', '利息費用（還息不還本）',
  '不動產修繕維養費用', '投資支出', '捐款', '其他'
];

const TABLE_LABELS = {
  income: '月收入', expense: '月支出',
  income_categories: '收入分類', expense_categories: '支出分類',
  loans: '貸款', loan_rate_history: '貸款利率歷史',
  investment_categories: '投資分類', investment_tx: '投資交易',
  activity_log: '操作日誌',
};

function diffRecords(before, after) {
  const changed = {};
  const allKeys = new Set([...Object.keys(before), ...Object.keys(after)]);
  for (const key of allKeys) {
    if (key === 'id' || key === 'createdAt') continue;
    if (String(before[key] ?? '') !== String(after[key] ?? '')) {
      changed[key] = { before: before[key] ?? '', after: after[key] ?? '' };
    }
  }
  return changed;
}

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const { user, apisReady } = useAuth();

  const [data, setData] = useState({
    income: [], expense: [],
    income_categories: [], expense_categories: [],
    loans: [], loan_rate_history: [],
    investment_categories: [], investment_tx: [],
    activity_log: [],
  });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const loadSheet = useCallback(async (sheetName) => {
    try {
      const rows = await readSheet(sheetName);
      setData(prev => ({ ...prev, [sheetName]: rows }));
      return rows;
    } catch (e) {
      const msg = e?.result?.error?.message || e?.message || String(e);
      setError(msg);
      console.warn(`[loadSheet] ${sheetName} 載入失敗:`, msg);
      return [];
    }
  }, []);

  // 初始化分類（首次使用時自動建立預設分類）
  const initCategories = useCallback(async () => {
    const incCats = await readSheet('income_categories');
    if (incCats.length === 0) {
      for (let i = 0; i < DEFAULT_INCOME_CATEGORIES.length; i++) {
        await appendRow('income_categories', {
          id: uuid(), name: DEFAULT_INCOME_CATEGORIES[i],
          isDefault: 'true', sortOrder: String(i), createdAt: new Date().toISOString()
        });
      }
    }
    const expCats = await readSheet('expense_categories');
    if (expCats.length === 0) {
      for (let i = 0; i < DEFAULT_EXPENSE_CATEGORIES.length; i++) {
        await appendRow('expense_categories', {
          id: uuid(), name: DEFAULT_EXPENSE_CATEGORIES[i],
          isDefault: 'true', sortOrder: String(i), createdAt: new Date().toISOString()
        });
      }
    }
  }, []);

  useEffect(() => {
    if (!user || !apisReady) return;
    setLoading(true);
    const sheets = Object.values(SHEETS);
    Promise.all(sheets.map(s => loadSheet(s)))
      .then(() => initCategories())
      .then(() => Promise.all([
        loadSheet(SHEETS.INCOME_CATEGORIES),
        loadSheet(SHEETS.EXPENSE_CATEGORIES),
      ]))
      .finally(() => setLoading(false));
  }, [user, apisReady, loadSheet, initCategories]);

  const writeLog = useCallback(async (action, tableName, recordId, summary, changedFields = {}) => {
    try {
      await appendRow('activity_log', {
        id: uuid(),
        timestamp: new Date().toISOString(),
        action,
        table: tableName,
        recordId,
        summary: `[${TABLE_LABELS[tableName] || tableName}] ${summary}`,
        changedFields: Object.keys(changedFields).length > 0
          ? JSON.stringify(changedFields, null, 0) : '',
      });
    } catch (e) {
      console.warn('[ActivityLog] 寫入失敗:', e.message);
    }
  }, []);

  const addRecord = useCallback(async (tableName, record) => {
    const row = { ...record, id: record.id || uuid(), createdAt: record.createdAt || new Date().toISOString() };
    await appendRow(tableName, row);
    await loadSheet(tableName);
    writeLog('CREATE', tableName, row.id, `新增 ${row.name || row.categoryName || row.id}`);
    return row;
  }, [loadSheet, writeLog]);

  const editRecord = useCallback(async (tableName, id, updates) => {
    const before = data[tableName]?.find(r => r.id === id) || {};
    const after = { ...before, ...updates };
    const diff = diffRecords(before, after);
    await updateRow(tableName, id, updates);
    await loadSheet(tableName);
    const label = after.name || after.categoryName || id;
    writeLog('UPDATE', tableName, id, `修改 ${label}`, diff);
  }, [data, loadSheet, writeLog]);

  const removeRecord = useCallback(async (tableName, id) => {
    const record = data[tableName]?.find(r => r.id === id) || {};
    await deleteRow(tableName, id);
    await loadSheet(tableName);
    writeLog('DELETE', tableName, id, `刪除 ${record.name || record.categoryName || id}`);
  }, [data, loadSheet, writeLog]);

  return (
    <AppContext.Provider value={{
      data, error, loading, SHEETS,
      loadSheet, addRecord, editRecord, removeRecord,
      clearError: () => setError(null),
    }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  return useContext(AppContext);
}
