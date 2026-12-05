// 範例資料（取自 TPEx 頁面截圖），供離線測試畫面用
const { toAD, parseBond } = require('./tpex');

async function getInstTrading(date, type = 'Daily') {
  const mul = { Daily: 1, Weekly: 4, Monthly: 15 }[type] || 1;
  const raw = [
    ['23445', '華邦電五', 830, 3627, 0, 0, 20167, 3893],
    ['23444', '華邦電四', 3300, 0, 0, 0, 7557, 7249],
    ['15697', '濱川七', 0, 0, 0, 0, 2750, 13],
    ['23031', '聯電一', 0, 0, 0, 10, 1409, 985],
    ['24922', '華新科二', 0, 0, 0, 0, 776, 419],
    ['49067', '正文七', 0, 0, 0, 0, 506, 184],
    ['62746', '台耀六', 1, 0, 0, 0, 859, 573],
    ['32896', '宜特六', 0, 0, 0, 0, 260, 101],
    ['30331', '威健八', 0, 120, 0, 0, 15, 300],
  ];
  const rows = raw.map(([code, name, fb, fs, tb, ts, db, ds]) => ({
    code, name,
    foreignNet: (fb - fs) * mul, trustNet: (tb - ts) * mul, dealerNet: (db - ds) * mul,
    totalNet: (fb - fs + tb - ts + db - ds) * mul,
  }));
  rows.sort((a, b) => b.totalNet - a.totalNet);
  return { date: toAD(date), type, title: '三大法人買賣轉(交)換債明細（範例資料）', endpoint: 'mock', rows };
}

async function getNewListings() {
  const raw = [
    ['4540', '全球傳動科技股份有限公司', '全球傳動科技股份有限公司國內第三次有擔保轉換公司債', '115/12/04'],
    ['3033', '威健實業股份有限公司', '威健實業股份有限公司國內第八次無擔保轉換公司債', '115/12/03'],
    ['7711', '永擎電子股份有限公司', '永擎電子股份有限公司國內第一次無擔保轉換公司債', '115/12/02'],
    ['2344', '華邦電子股份有限公司', '華邦電子股份有限公司國內第五次無擔保轉換公司債', '115/11/26'],
    ['1569', '濱川企業股份有限公司', '濱川企業股份有限公司國內第七次有擔保轉換公司債', '115/11/25'],
    ['4906', '正文科技股份有限公司', '正文科技股份有限公司國內第七次無擔保轉換公司債', '115/11/19'],
    ['6284', '佳邦科技股份有限公司', '佳邦科技股份有限公司國內第三次無擔保轉換公司債', '112/12/14'],
    ['8488', '吉源控股股份有限公司', '吉源控股股份有限公司中華民國境內第一次有擔保轉換公司債', '112/12/19'],
    ['1909', '榮成紙業股份有限公司', '榮成紙業股份有限公司國內第十二次無擔保轉換公司債', '110/12/20'],
  ];
  return { title: '最近上櫃轉(交)換公司債（範例資料）', rows: raw.map(([issuerCode, issuerName, bondName, listDate]) => ({ ...parseBond(issuerName, bondName), issuerCode, listDate, link: '' })).sort((a, b) => b.listDate.localeCompare(a.listDate)) };
}

async function getPutOptions() {
  const raw = [
    ['61172', '迎廣二', '116/05/28', 101.0025, 0.5],
    ['14722', '三洋實業二', '116/05/29', 101.0025, 0.5],
    ['14723', '三洋實業三', '116/06/17', 102.01, 1],
    ['31882', '鑫龍騰二', '116/06/20', 102.01, 1],
    ['25303', '華建三', '116/06/23', 100.5, 0.25],
    ['61565', '松上五', '116/06/25', 100, 0],
    ['61777', '達麗七', '116/06/25', 102.01, 1],
    ['25304', '華建四', '116/06/30', 100.5, 0.25],
    ['30401', '遠見一', '116/06/30', 102.01, 1],
  ];
  return { title: '轉(交)換公司債賣回權資料（範例資料）', rows: raw.map(([code, name, putDate, putPrice, putYield]) => ({ code, name, putDate, putPrice, putYield })) };
}

// 範例收盤價
async function getPrices() {
  const cb = {}, stock = {};
  const seed = (s) => [...s].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 1000;
  const codes = ['23445','23444','15697','23031','24922','49067','62746','32896','30331','45403','30338','77111','23445','15697','61172','14722','14723','31882','25303','61565','61777','25304','30401','62843','84881','19092'];
  for (const c of codes) {
    const n = seed(c);
    cb[c] = { name: '', close: +(100 + n / 15).toFixed(2), change: +((n % 7) - 3).toFixed(2), volume: n };
    const s = c.slice(0, 4);
    stock[s] = { name: '', close: +(20 + (seed(s) / 4)).toFixed(2), change: +(((seed(s) % 9) - 4) / 2).toFixed(2), market: '上櫃' };
  }
  return { cbDate: '115/12/03', cb, stock, errors: [] };
}

// 範例轉換價格：讓溢價率落在 -5% ~ 40%
async function getConversionPrices() {
  const { cb, stock } = await getPrices();
  const map = {};
  Object.keys(cb).forEach((c, i) => {
    const st = stock[c.slice(0, 4)], prem = ((i * 7) % 45 - 5) / 100;
    if (st) map[c] = { convPrice: +((st.close * 100) / (cb[c].close / (1 + prem))).toFixed(2), origConvPrice: null, convDate: '115/11/01', source: '範例' };
  });
  return { map, period: '115/11', errors: [] };
}

module.exports = { getInstTrading, getNewListings, getPutOptions, getPrices, getConversionPrices };
