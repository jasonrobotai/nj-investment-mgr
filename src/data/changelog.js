// ─── 系統版本歷史記錄 ────────────────────────────────────────────────────────
// 每次功能更新請在此新增版本條目（最新版本放最上面）
// type: 'add' | 'fix' | 'remove' | 'improve'

export const CHANGELOG = [
  {
    version: '1.2.0',
    date: '2026-04-18',
    title: '手續費欄位、版本更新記錄頁面',
    items: [
      { type: 'add', text: '投資組合：交易新增「手續費」欄位，買入手續費計入持倉成本，賣出手續費從已實現損益扣除' },
      { type: 'add', text: '投資組合：交易記錄表格新增手續費顯示欄' },
      { type: 'add', text: '新增「版本更新記錄」頁面（側邊欄），顯示系統每次更新的功能變更明細，支援類型篩選與關鍵字搜尋' },
      { type: 'fix', text: 'google.js：investment_tx SHEET_HEADERS 新增 fee 欄位' },
    ],
  },
  {
    version: '1.1.0',
    date: '2026-04-17',
    title: '投資損益計算修正',
    items: [
      { type: 'fix', text: '投資組合：修正賣出後持倉 totalCost 未同步更新的問題（持倉成本現依賣出時的移動平均成本扣除剩餘部位）' },
      { type: 'fix', text: '投資組合：修正已實現損益計算錯誤——改為依日期正序逐筆重算移動平均成本，賣出時取當下的平均成本計算損益，避免全數賣出後除零問題' },
      { type: 'fix', text: '投資組合：交易記錄「類型」欄位顯示錯誤（賣出顯示為「賣入」），修正為正確的「買入」/「賣出」' },
    ],
  },
  {
    version: '1.0.0',
    date: '2026-04-15',
    title: '系統初始版本',
    items: [
      { type: 'add', text: '儀表板：月收支摘要、貸款總覽、投資損益統計' },
      { type: 'add', text: '月收入：動態分類管理、新增/編輯/刪除收入記錄' },
      { type: 'add', text: '月支出：動態分類管理、新增/編輯/刪除支出記錄' },
      { type: 'add', text: '貸款管理：支援還本息/還息不還本兩種還款類型，等額本息/等額本金兩種攤還方式，自動計算每期本金/利息/總還款，完整攤還表' },
      { type: 'add', text: '投資組合：依分類管理股票/基金/黃金等金融商品，買賣記錄追蹤，持倉摘要含未實現損益與投報率，已實現損益依日期區間篩選' },
      { type: 'add', text: '投資組合：整合 Yahoo Finance（allOrigins CORS proxy）自動抓取即時報價' },
      { type: 'add', text: '操作記錄：自動記錄所有新增、修改、刪除操作，支援展開查看欄位變更前後值' },
      { type: 'add', text: '系統設定：試算表 ID 設定（支援 iOS PWA localStorage 隔離情境）' },
      { type: 'add', text: 'Google Sheets API v4 作為資料庫，Google OAuth 2.0 登入' },
      { type: 'add', text: 'Firebase Hosting 部署至 https://nj-investment-mgr.web.app' },
      { type: 'add', text: '暗色 GitHub 風格介面主題（#0d1117 背景）' },
    ],
  },
];

export const CURRENT_VERSION = CHANGELOG[0].version;
