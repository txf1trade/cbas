// Vercel 函式共用：選資料來源、CDN 快取、錯誤處理
const src = process.env.MOCK ? require('./mock') : require('./tpex');
const { getPrices } = process.env.MOCK ? require('./mock') : require('./prices');
const { getConversionPrices } = process.env.MOCK ? require('./mock') : require('./conv');

const memo = new Map(); // 同一個執行個體內的記憶體快取
const TTL = 10 * 60 * 1000;

function handle(keyFn, fn) {
  return async (req, res) => {
    const q = req.query || {};
    const key = keyFn(q);
    try {
      let hit = memo.get(key);
      if (!hit || Date.now() - hit.t > TTL) {
        hit = { t: Date.now(), v: await fn(q) };
        memo.set(key, hit);
      }
      // 讓 Vercel CDN 快取 10 分鐘，過期後先回舊資料再背景更新
      res.setHeader('Cache-Control', 's-maxage=600, stale-while-revalidate=3600');
      res.status(200).json(hit.v);
    } catch (e) {
      console.error(e);
      res.setHeader('Cache-Control', 'no-store');
      res.status(502).json({ error: e.message });
    }
  };
}

module.exports = { handle, src, getPrices, getConversionPrices };
