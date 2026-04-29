export const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

export const SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/userinfo.email'
].join(' ');

export const DISCOVERY_DOCS = [
  'https://sheets.googleapis.com/$discovery/rest?version=v4',
  'https://www.googleapis.com/discovery/v1/apis/drive/v3/rest'
];

export const SPREADSHEET_NAME = '盈佳投資管理系統';

// 若設定此值，跳過所有 Drive API 搜尋，直接使用此試算表 ID
export const SPREADSHEET_ID = '';

export const SHEETS = {
  INCOME:               'income',
  EXPENSE:              'expense',
  INCOME_CATEGORIES:    'income_categories',
  EXPENSE_CATEGORIES:   'expense_categories',
  LOANS:                'loans',
  LOAN_RATE_HISTORY:    'loan_rate_history',
  INVESTMENT_CATEGORIES:'investment_categories',
  INVESTMENT_TX:        'investment_tx',
  ACTIVITY_LOG:         'activity_log',
};

export const SHEET_HEADERS = {
  income:               ['id','categoryId','categoryName','amount','date','notes','createdAt','currency'],
  expense:              ['id','categoryId','categoryName','amount','date','notes','autoFromLoan','loanId','createdAt','currency'],
  income_categories:    ['id','name','isDefault','sortOrder','createdAt'],
  expense_categories:   ['id','name','isDefault','sortOrder','createdAt'],
  loans:                ['id','name','bank','principal','interestRate','termMonths','startDate','repaymentType','loanMethod','propertyRef','status','settledDate','notes','createdAt'],
  loan_rate_history:    ['id','loanId','rate','effectiveDate','notes','createdAt'],
  investment_categories:['id','name','sortOrder','priceType','ticker','currency','createdAt'],
  investment_tx:        ['id','categoryId','categoryName','symbol','assetName','currency','txType','price','shares','fee','date','notes','createdAt'],
  activity_log:         ['id','timestamp','action','table','recordId','summary','changedFields'],
};
