// TPEx（櫃買中心）可轉債資料抓取
// 新版網站的頁面資料都來自：POST https://www.tpex.org.tw/www/zh-tw/bond/{code}
// body 為 application/x-www-form-urlencoded，至少要帶 response=json

const BASE = 'https://www.tpex.org.tw';
const API = `${BASE}/www/zh-tw/bond`;

const HEADERS = {
  'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36',
  Accept: 'application/json, text/javascript, */*; q=0.01',
  'X-Requested-With': 'XMLHttpRequest',
  Origin: BASE,
};

// 三大法人明細的端點名稱沒有公開文件，依序嘗試；可用環境變數 TPEX_INST_CODE 指定
const INST_CANDIDATES = [
  process.env.TPEX_INST_CODE,
  'newCb3itrade', // 已由瀏覽器 Network 確認（2026-12-04）
  'cbInstTrading',
  'cbInst',
  'instTrading',
  'cbInstDetail',
  'cbInstitutional',
].filter(Boolean);

const INST_PAGE = `${BASE}/zh-tw/bond/info/statistics-cb/inst-trading/day.html`;
const KNOWN_OTHER = new Set(['cbDaily', 'convSearch', 'convDelist', 'putProvision', 'cbMode', 'cbSuspend', 'cbCoupon']);

// ---------- 小工具 ----------
const num = (v) => {
  if (v === null || v === undefined) return 0;
  const n = Number(String(v).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
};
const clean = (v) => String(v ?? '').replace(/<[^>]*>/g, '').trim();
const pad = (n) => String(n).padStart(2, '0');

/** 接受 2026-12-03 / 2026/12/03 / 115/12/03，回傳西元 YYYY/MM/DD */
function toAD(dateStr) {
  if (!dateStr) {
    const d = new Date(Date.now() + 8 * 3600 * 1000); // 台北時間
    return `${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}`;
  }
  const [y, m, d] = String(dateStr).split(/[-/]/).map(Number);
  const year = y < 1911 ? y + 1911 : y;
  return `${year}/${pad(m)}/${pad(d)}`;
}

async function post(code, params = {}) {
  const body = new URLSearchParams({ id: '', response: 'json', ...params });
  const res = await fetch(`${API}/${code}`, {
    method: 'POST',
    headers: { ...HEADERS, Referer: INST_PAGE },
    body,
  });
  if (!res.ok) throw new Error(`${code} HTTP ${res.status}`);
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`${code} 回傳不是 JSON（可能端點名稱不對）`);
  }
  if (json.stat && String(json.stat).toLowerCase() !== 'ok') {
    throw new Error(`${code} stat=${json.stat}`);
  }
  return json;
}

/** TPEx 回傳格式為 { tables:[{title, fields, data}] }，舊版為 aaData */
function firstTable(json) {
  const t = json.tables?.find((x) => Array.isArray(x.data) && x.data.length) || json.tables?.[0];
  if (t) return { title: t.title || '', fields: t.fields || [], data: t.data || [] };
  if (json.aaData) return { title: '', fields: [], data: json.aaData };
  return { title: '', fields: [], data: [] };
}

// ---------- 三大法人買賣明細（日報） ----------
let instCodeCache = null;

/** 從頁面 HTML / JS 找出 /www/zh-tw/bond/xxx 這類 API 路徑 */
async function discoverInstCode() {
  try {
    const html = await (await fetch(INST_PAGE, { headers: { 'User-Agent': HEADERS['User-Agent'] } })).text();
    const sources = [html];
    const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => new URL(m[1], INST_PAGE).href);
    for (const src of scripts.filter((s) => s.startsWith(BASE)).slice(0, 15)) {
      try {
        sources.push(await (await fetch(src)).text());
      } catch {}
    }
    const found = new Set();
    for (const s of sources) {
      for (const m of s.matchAll(/www\/zh-tw\/bond\/([A-Za-z0-9_]+)/g)) found.add(m[1]);
    }
    return [...found].filter((c) => !KNOWN_OTHER.has(c));
  } catch {
    return [];
  }
}

async function fetchInstRaw(params) {
  const tried = [];
  const candidates = instCodeCache ? [instCodeCache] : [...INST_CANDIDATES];
  let discovered = false;

  for (let i = 0; i < candidates.length; i++) {
    const code = candidates[i];
    try {
      const json = await post(code, params);
      if (json.tables || json.aaData) {
        instCodeCache = code;
        return { code, json };
      }
      tried.push(`${code}: 無 tables`);
    } catch (e) {
      tried.push(e.message);
    }
    // 已知名稱都失敗時，才去網頁 JS 裡找端點
    if (i === candidates.length - 1 && !discovered) {
      discovered = true;
      for (const c of await discoverInstCode()) if (!candidates.includes(c)) candidates.push(c);
    }
  }
  throw new Error(
    '找不到三大法人 API 端點。請在瀏覽器開啟頁面 → F12 → Network，按「查詢」後看 POST 到 /www/zh-tw/bond/ 的名稱，' +
      '再用環境變數 TPEX_INST_CODE=名稱 啟動。嘗試紀錄：' + tried.join(' | ')
  );
}

/**
 * 取得某日三大法人買賣可轉債明細
 * 欄位順序（與網頁相同）：代號, 名稱, 外資[買,賣,淨], 投信[買,賣,淨], 自營商[買,賣,淨], 三大法人合計
 */
const INST_TYPES = { Daily: 'Daily', Weekly: 'Weekly', Monthly: 'Monthly' };

async function getInstTrading(date, type = 'Daily') {
  // date 留空時 TPEx 會回傳最近一期；週報給該週任一天、月報給該月任一天
  const ad = date ? toAD(date) : '';
  const { code, json } = await fetchInstRaw({ type: INST_TYPES[type] || 'Daily', date: ad });
  const d = String(json.date || '');
  const dataDate = /^\d{8}$/.test(d) ? `${d.slice(0, 4)}/${d.slice(4, 6)}/${d.slice(6)}` : ad;
  const t = firstTable(json);
  const rows = t.data
    .filter((r) => Array.isArray(r) && r.length >= 11 && /\d/.test(clean(r[0])))
    .map((r) => {
      const foreign = num(r[2]) - num(r[3]);
      const trust = num(r[5]) - num(r[6]);
      const dealer = num(r[8]) - num(r[9]);
      return {
        code: clean(r[0]),
        name: clean(r[1]),
        foreignNet: num(r[4]) || foreign,
        trustNet: num(r[7]) || trust,
        dealerNet: num(r[10]) || dealer,
        totalNet: r.length > 11 ? num(r[11]) : foreign + trust + dealer,
      };
    });
  rows.sort((a, b) => b.totalNet - a.totalNet);
  return { date: dataDate, type, title: t.title, endpoint: code, rows };
}

// ---------- 最近上櫃可轉債 ----------
async function getNewListings() {
  const t = firstTable(await post('convSearch'));
  // 發行機構代碼, 發行機構名稱, 債券名稱, 掛牌日期, 發行資料(連結)
  const rows = t.data.map((r) => {
    const link = String(r[4] ?? '').match(/href="([^"]+)"/)?.[1] || (String(r[4] ?? '').startsWith('http') ? r[4] : '');
    return { ...parseBond(clean(r[1]), clean(r[2])), issuerCode: clean(r[0]), listDate: clean(r[3]), link };
  });
  rows.sort((a, b) => b.listDate.localeCompare(a.listDate)); // 最新在上
  return { title: t.title, rows };
}

const CN_NUM = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
const cnToInt = (s) => {
  if (/^\d+$/.test(s)) return +s;
  if (s.length === 1) return CN_NUM[s] ?? 0;
  if (s[0] === '十') return 10 + (CN_NUM[s[1]] ?? 0);           // 十一
  return (CN_NUM[s[0]] ?? 0) * 10 + (CN_NUM[s[2] ?? ''] ?? 0); // 二十、二十一
};

/** 「佳邦科技股份有限公司國內第三次無擔保轉換公司債」→ 公司/次數/擔保/種類 */
function parseBond(issuerName, bondName) {
  const company = issuerName.replace(/(股份)?有限公司$/, '').replace(/-?KY$/i, '-KY').trim() || issuerName;
  const m = bondName.match(/第([一二三四五六七八九十\d]+)次/);
  const series = m ? cnToInt(m[1]) : 0;
  const secured = /無擔保/.test(bondName) ? '無擔保' : /擔保/.test(bondName) ? '有擔保' : '-';
  const kind = /交換/.test(bondName) ? '交換債' : /附認股/.test(bondName) ? '附認股' : '轉換債';
  return { company, series, seriesText: m ? `第${m[1]}次` : '-', secured, kind, bondName };
}

// ---------- 賣回權資料 ----------
async function getPutOptions() {
  const t = firstTable(await post('putProvision'));
  // 代號, 名稱, 賣回日期, 賣回金額, 賣回收益率(%)
  const rows = t.data.map((r) => ({
    code: clean(r[0]),
    name: clean(r[1]),
    putDate: clean(r[2]),
    putPrice: num(r[3]),
    putYield: num(r[4]),
  }));
  rows.sort((a, b) => a.putDate.localeCompare(b.putDate));
  return { title: t.title, rows };
}

module.exports = { getInstTrading, getNewListings, getPutOptions, toAD, firstTable, parseBond };
