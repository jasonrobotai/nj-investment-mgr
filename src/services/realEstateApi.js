const LS_KEY = 'ims_realestate_id';

export function getRealEstateId() {
  return localStorage.getItem(LS_KEY) || '';
}

/**
 * 從不動產管理系統試算表讀取物件清單
 * @returns {Promise<Array<{ id: string, name: string, address: string, type: string }>>}
 */
export async function fetchRealEstateProperties() {
  const id = getRealEstateId();
  if (!id) return [];

  try {
    const resp = await window.gapi.client.sheets.spreadsheets.values.get({
      spreadsheetId: id,
      range: 'properties!A:ZZ',
    });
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
  } catch (e) {
    console.warn('[realEstateApi] 讀取物件失敗:', e?.message);
    return [];
  }
}
