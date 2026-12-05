// 轉換價格：公開資訊觀測站（MOPS）債券月報 t120sb02
// 欄位用表頭名稱對應（最新認股/轉換價格、發行時認股/轉換價格、生效日期、債券代號）
const URL_T120 = 'https://mopsov.twse.com.tw/mops/web/ajax_t120sb02';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';

const strip = (s) => String(s ?? '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, '').trim();
const num = (v) => {
  const n = Number(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** 把 HTML 表格轉成二維陣列（不需套件） */
function htmlRows(html) {
  const rows = [];
  for (const tr of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...tr[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((m) => strip(m[1]));
    if (cells.length) rows.push(cells);
  }
  return rows;
}

async function fetchMonth(extra = {}) {
  const body = new URLSearchParams({
    encodeURIComponent: '1', step: '12', firstin: '1', off: '1',
    bond_kind: '5', nh: 'n', issuer_stock_code_1: '0000', issuer_stock_code_2: '9999', ...extra,
  });
  const res = await fetch(URL_T120, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA, Referer: 'https://mopsov.twse.com.tw/mops/web/t120sb02' },
    body,
  });
  if (!res.ok) throw new Error(`MOPS HTTP ${res.status}`);
  return res.text();
}

function parse(html) {
  const rows = htmlRows(html);
  // 表頭：含「最新」且含「價格」的那一列
  const hIdx = rows.findIndex((r) => r.some((c) => /最新(認股|轉換|交換)價格/.test(c)));
  if (hIdx < 0) return {};
  const h = rows[hIdx];
  const find = (re) => h.findIndex((c) => re.test(c));
  const iCode = find(/債券(代號|代碼)/);
  const iLatest = find(/最新(認股|轉換|交換)價格$/);
  const iLatestDate = find(/最新(認股|轉換|交換)價格生效/);
  const iOrig = find(/發行時(認股|轉換|交換)價格/);

  const map = {};
  for (const r of rows.slice(hIdx + 1)) {
    // 有些表格表頭只有部分欄位對齊，債券代號找不到時就找 5~6 碼數字
    const code = iCode >= 0 && /^\d{4,6}[A-Z]?$/.test(r[iCode]) ? r[iCode] : r.find((c) => /^\d{5,6}$/.test(c));
    if (!code) continue;
    const latest = num(r[iLatest]);
    const orig = iOrig >= 0 ? num(r[iOrig]) : null;
    if (!latest && !orig) continue;
    map[code] = { convPrice: latest ?? orig, origConvPrice: orig, convDate: iLatestDate >= 0 ? r[iLatestDate] : '', source: latest ? 'MOPS 最新' : 'MOPS 發行時' };
  }
  return map;
}

/** 當月沒有資料（月初尚未申報）就往前找 */
async function getConversionPrices() {
  const errors = [];
  const now = new Date(Date.now() + 8 * 3600 * 1000);
  const tries = [{}];
  for (let back = 0; back < 3; back++) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
    tries.push({ year: String(d.getUTCFullYear() - 1911), month: String(d.getUTCMonth() + 1).padStart(2, '0') });
  }
  for (const t of tries) {
    try {
      const map = parse(await fetchMonth(t));
      if (Object.keys(map).length > 20) return { map, period: t.year ? `${t.year}/${t.month}` : '最新', errors };
    } catch (e) {
      errors.push(e.message);
    }
  }
  return { map: {}, period: '', errors: errors.length ? errors : ['MOPS 查無轉換價格資料'] };
}

module.exports = { getConversionPrices, parse, htmlRows };
