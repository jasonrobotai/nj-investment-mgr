import { SPREADSHEET_NAME, SHEET_HEADERS, SPREADSHEET_ID as HARDCODED_ID } from '../config/google';

const LS_KEY = 'ims_spreadsheet_id';
let spreadsheetId = null;

export function clearSpreadsheetCache() {
  spreadsheetId = null;
}

export async function getOrCreateSpreadsheet() {
  if (HARDCODED_ID) { spreadsheetId = HARDCODED_ID; return spreadsheetId; }
  if (spreadsheetId) return spreadsheetId;
  const stored = localStorage.getItem(LS_KEY);
  if (stored) { spreadsheetId = stored; return spreadsheetId; }

  // 嘗試 Drive 搜尋
  try {
    const resp = await window.gapi.client.drive.files.list({
      q: `name='${SPREADSHEET_NAME}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`,
      fields: 'files(id,name)',
      pageSize: 1,
    });
    const files = resp.result.files;
    if (files && files.length > 0) {
      spreadsheetId = files[0].id;
      localStorage.setItem(LS_KEY, spreadsheetId);
      return spreadsheetId;
    }
  } catch (e) {
    console.warn('[getOrCreateSpreadsheet] Drive search failed:', e?.message);
  }

  // 建立新試算表
  const createResp = await window.gapi.client.sheets.spreadsheets.create({
    resource: { properties: { title: SPREADSHEET_NAME } }
  });
  spreadsheetId = createResp.result.spreadsheetId;
  localStorage.setItem(LS_KEY, spreadsheetId);
  return spreadsheetId;
}

export async function readSheet(sheetName) {
  const id = await getOrCreateSpreadsheet();
  let resp;
  try {
    resp = await window.gapi.client.sheets.spreadsheets.values.get({
      spreadsheetId: id,
      range: `${sheetName}!A:ZZ`
    });
  } catch (e) {
    const msg = e?.result?.error?.message || e?.message || '';
    if (msg.includes('Unable to parse range') || msg.includes('not found')) {
      const headers = SHEET_HEADERS[sheetName];
      if (headers) await ensureSheetTab(sheetName, headers);
      return [];
    }
    throw e;
  }
  const values = resp.result.values;
  if (!values || values.length < 2) return [];
  const headers = values[0];
  return values.slice(1)
    .filter(row => row.some(cell => cell !== ''))
    .map(row => {
      const obj = {};
      headers.forEach((h, i) => { obj[h] = row[i] ?? ''; });
      return obj;
    });
}

async function getActualHeaders(spreadsheetId, sheetName) {
  try {
    const resp = await window.gapi.client.sheets.spreadsheets.values.get({
      spreadsheetId, range: `${sheetName}!1:1`
    });
    const row = resp.result.values?.[0];
    if (row && row.length > 0) return row;
    return SHEET_HEADERS[sheetName] || [];
  } catch (e) {
    const msg = e?.result?.error?.message || e?.message || '';
    if (e?.status === 400 || msg.includes('Unable to parse range') || msg.includes('not found')) {
      const headers = SHEET_HEADERS[sheetName] || [];
      await ensureSheetTab(sheetName, headers);
      return headers;
    }
    throw e;
  }
}

async function ensureMissingColumns(spreadsheetId, sheetName, actualHeaders, dataKeys) {
  const missing = dataKeys.filter(k => k && !actualHeaders.includes(k));
  if (missing.length === 0) return actualHeaders;
  const newHeaders = [...actualHeaders, ...missing];
  await window.gapi.client.sheets.spreadsheets.values.update({
    spreadsheetId, range: `${sheetName}!A1`,
    valueInputOption: 'RAW',
    resource: { values: [newHeaders] }
  });
  return newHeaders;
}

export async function appendRow(sheetName, data) {
  const id = await getOrCreateSpreadsheet();
  let headers = await getActualHeaders(id, sheetName);
  headers = await ensureMissingColumns(id, sheetName, headers, Object.keys(data));
  const row = headers.map(h => data[h] ?? '');
  await window.gapi.client.sheets.spreadsheets.values.append({
    spreadsheetId: id,
    range: `${sheetName}!A:A`,
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    resource: { values: [row] }
  });
}

export async function updateRow(sheetName, rowId, data) {
  const id = await getOrCreateSpreadsheet();
  const resp = await window.gapi.client.sheets.spreadsheets.values.get({
    spreadsheetId: id, range: `${sheetName}!A:ZZ`
  });
  const values = resp.result.values;
  if (!values || values.length < 2) throw new Error('Row not found');
  let headers = values[0];
  headers = await ensureMissingColumns(id, sheetName, headers, Object.keys(data));
  const rows = values.slice(1).filter(row => row.some(cell => cell !== ''));
  const idx = rows.findIndex(row => row[headers.indexOf('id')] === rowId);
  if (idx === -1) throw new Error('Row not found');
  const existing = {};
  headers.forEach((h, i) => { existing[h] = rows[idx][i] ?? ''; });
  const merged = { ...existing, ...data };
  const row = headers.map(h => merged[h] ?? '');
  const allRawRows = values.slice(1);
  const rawIdx = allRawRows.findIndex(row => row[headers.indexOf('id')] === rowId);
  const sheetRow = rawIdx + 2;
  await window.gapi.client.sheets.spreadsheets.values.update({
    spreadsheetId: id,
    range: `${sheetName}!A${sheetRow}`,
    valueInputOption: 'RAW',
    resource: { values: [row] }
  });
}

export async function ensureSheetTab(sheetName, headers) {
  try {
    const id = await getOrCreateSpreadsheet();
    const ssResp = await window.gapi.client.sheets.spreadsheets.get({
      spreadsheetId: id, fields: 'sheets.properties'
    });
    const exists = ssResp.result.sheets.some(s => s.properties.title === sheetName);
    if (exists) return;
    await window.gapi.client.sheets.spreadsheets.batchUpdate({
      spreadsheetId: id,
      resource: { requests: [{ addSheet: { properties: { title: sheetName } } }] }
    });
    await window.gapi.client.sheets.spreadsheets.values.update({
      spreadsheetId: id, range: `${sheetName}!A1`,
      valueInputOption: 'RAW',
      resource: { values: [headers] }
    });
  } catch (e) {
    console.warn(`[ensureSheetTab] ${sheetName} 建立失敗:`, e?.message);
  }
}

export async function deleteRow(sheetName, rowId) {
  const id = await getOrCreateSpreadsheet();
  const ssResp = await window.gapi.client.sheets.spreadsheets.get({
    spreadsheetId: id, fields: 'sheets.properties'
  });
  const sheet = ssResp.result.sheets.find(s => s.properties.title === sheetName);
  if (!sheet) throw new Error('Sheet not found');
  const sheetId = sheet.properties.sheetId;
  const all = await readSheet(sheetName);
  const idx = all.findIndex(r => r.id === rowId);
  if (idx === -1) throw new Error('Row not found');
  const sheetRow = idx + 1;
  await window.gapi.client.sheets.spreadsheets.batchUpdate({
    spreadsheetId: id,
    resource: {
      requests: [{
        deleteDimension: {
          range: { sheetId, dimension: 'ROWS', startIndex: sheetRow, endIndex: sheetRow + 1 }
        }
      }]
    }
  });
}
