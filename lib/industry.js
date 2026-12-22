// 母股產業族群：證交所（上市）與櫃買（上櫃）公司基本資料的「產業別」
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36';
const TWSE = 'https://openapi.twse.com.tw/v1/opendata/t187ap03_L';
const TPEX = 'https://www.tpex.org.tw/openapi/v1/mopsfin_t187ap03_O';

// 產業別代碼 → 名稱（證交所／櫃買共用代碼）
const NAMES = {
  '01': '水泥', '02': '食品', '03': '塑膠', '04': '紡織纖維', '05': '電機機械', '06': '電器電纜',
  '08': '玻璃陶瓷', '09': '造紙', '10': '鋼鐵', '11': '橡膠', '12': '汽車', '14': '建材營造',
  '15': '航運', '16': '觀光餐旅', '17': '金融保險', '18': '貿易百貨', '19': '綜合', '20': '其他',
  '21': '化學', '22': '生技醫療', '23': '油電燃氣', '24': '半導體', '25': '電腦及週邊',
  '26': '光電', '27': '通信網路', '28': '電子零組件', '29': '電子通路', '30': '資訊服務',
  '31': '其他電子', '32': '文化創意', '33': '農業科技', '34': '電子商務', '35': '綠能環保',
  '36': '數位雲端', '37': '運動休閒', '38': '居家生活', '80': '管理股票', '91': '存託憑證',
};
const toName = (v) => {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (/^\d{1,2}$/.test(s)) return NAMES[s.padStart(2, '0')] || `產業${s}`;
  return s.replace(/(工業|業)$/, ''); // 已是名稱：「半導體業」→「半導體」
};

// 欄位名稱用比對的，不寫死（中文或英文 key 都可以）
const pickKey = (o, res) => Object.keys(o).find((k) => res.some((re) => re.test(k)));

async function fetchList(url, market) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`${market} 公司基本資料 HTTP ${res.status}`);
  const arr = await res.json();
  if (!Array.isArray(arr) || !arr.length) throw new Error(`${market} 公司基本資料是空的`);
  const kCode = pickKey(arr[0], [/公司代號/, /^SecuritiesCompanyCode$/i, /CompanyCode/i, /代號/]);
  const kInd = pickKey(arr[0], [/產業別/, /IndustryCode/i, /Industry/i, /產業/]);
  if (!kCode || !kInd) throw new Error(`${market} 公司基本資料找不到代號或產業別欄位`);
  const map = {};
  for (const o of arr) {
    const code = String(o[kCode] ?? '').trim();
    const ind = toName(o[kInd]);
    if (/^\d{4}$/.test(code) && ind) map[code] = ind;
  }
  return map;
}

async function getIndustries() {
  const [a, b] = await Promise.allSettled([fetchList(TWSE, '上市'), fetchList(TPEX, '上櫃')]);
  return {
    map: { ...(a.value || {}), ...(b.value || {}) },
    errors: [a, b].filter((x) => x.status === 'rejected').map((x) => x.reason.message),
  };
}

module.exports = { getIndustries, toName };
