// 收盤價：可轉債（TPEx 每日行情 RSta0113）＋ 母股（TWSE 上市 / TPEx 上櫃 OpenAPI）
const BASE = 'https://www.tpex.org.tw';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';

const TWSE_DAY_ALL = 'https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL';
const TPEX_DAY_ALL = 'https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes';

const num = (v) => {
  const s = String(v ?? '').replace(/[,\s+]/g, '').replace(/^X/, '');
  if (s === '' || s === '--' || s === '---') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};
const pad = (n) => String(n).padStart(2, '0');

// ---------- 可轉債收盤價 ----------
async function postForm(code, params) {
  const res = await fetch(`${BASE}/www/zh-tw/bond/${code}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'User-Agent': UA, Origin: BASE },
    body: new URLSearchParams({ id: '', response: 'json', ...params }),
  });
  if (!res.ok) throw new Error(`${code} HTTP ${res.status}`);
  return res.json();
}

/** 取得最新一份 RSta0113 檔案路徑（本月沒有就找上個月） */
async function latestCbFile() {
  const now = new Date(Date.now() + 8 * 3600 * 1000);
  for (let back = 0; back < 2; back++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
    const json = await postForm('cbDaily', { date: `${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}/01`, fileCode: 'rsta0113' });
    const rows = (json.tables?.[0]?.data || []).filter((r) => r[1]);
    if (rows.length) {
      rows.sort((a, b) => String(b[1]).localeCompare(String(a[1]))); // 檔名含西元日期，字串排序即可
      return { date: rows[0][0], path: rows[0][1] };
    }
  }
  throw new Error('找不到可轉債每日行情檔');
}

function parseCsvLine(line) {
  const out = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { out.push(cur.trim()); cur = ''; }
    else cur += c;
  }
  out.push(cur.trim());
  return out;
}

async function getCbPrices() {
  const { date, path } = await latestCbFile();
  const buf = await (await fetch(new URL(path, BASE), { headers: { 'User-Agent': UA } })).arrayBuffer();
  const text = new TextDecoder('big5').decode(buf); // CP950
  const lines = text.split(/\r?\n/).map(parseCsvLine);

  // 找表頭（含「代號」與「收市」），欄位用名稱對應，不寫死位置
  const hIdx = lines.findIndex((r) => r.includes('代號') && r.some((c) => c.includes('收市')));
  if (hIdx < 0) throw new Error('RSta0113 格式無法辨識');
  const h = lines[hIdx];
  const col = (name) => h.findIndex((c) => c.includes(name));
  const iCode = col('代號'), iName = col('名稱'), iType = col('交易'), iClose = col('收市'), iChg = col('漲跌'), iVol = col('單位');
  const iRef = [col('參價'), col('均價')].find((i) => i >= 0) ?? -1; // 無成交時的參考價

  const map = {};
  for (const r of lines.slice(hIdx + 1)) {
    const code = r[iCode];
    if (!/^\d{4,6}[A-Z]?$/.test(code || '')) continue;
    if (iType >= 0 && r[iType] && !r[iType].includes('等價')) continue; // 只取等價（電腦撮合）
    const close = num(r[iClose]);
    const ref = iRef >= 0 ? num(r[iRef]) : null;
    map[code] = { name: r[iName], close: close ?? ref, change: close == null ? null : num(r[iChg]), volume: num(r[iVol]), noTrade: close == null };
  }
  return { date, map };
}

// ---------- 母股收盤價 ----------
const pick = (o, keys) => { for (const k of keys) if (o[k] !== undefined) return o[k]; };

async function fetchStockList(url, market) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`${market} HTTP ${res.status}`);
  const arr = await res.json();
  const map = {};
  for (const o of arr) {
    const code = String(pick(o, ['Code', 'SecuritiesCompanyCode', '證券代號', '代號']) ?? '').trim();
    if (!code) continue;
    map[code] = {
      name: String(pick(o, ['Name', 'CompanyName', '證券名稱', '名稱']) ?? '').trim(),
      close: num(pick(o, ['ClosingPrice', 'Close', '收盤價', '收盤'])),
      change: num(pick(o, ['Change', '漲跌價差', '漲跌'])),
      market,
    };
  }
  return map;
}

async function getStockPrices() {
  const [twse, tpex] = await Promise.allSettled([fetchStockList(TWSE_DAY_ALL, '上市'), fetchStockList(TPEX_DAY_ALL, '上櫃')]);
  const map = { ...(twse.value || {}), ...(tpex.value || {}) };
  const errors = [twse, tpex].filter((x) => x.status === 'rejected').map((x) => x.reason.message);
  return { map, errors };
}

async function getPrices() {
  const [cb, stock] = await Promise.allSettled([getCbPrices(), getStockPrices()]);
  return {
    cbDate: cb.value?.date || '',
    cb: cb.value?.map || {},
    stock: stock.value?.map || {},
    errors: [cb.reason?.message, ...(stock.value?.errors || []), stock.reason?.message].filter(Boolean),
  };
}

module.exports = { getPrices };
