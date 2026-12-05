// 可轉債系統 — 啟動：node server.js   (預設 http://localhost:3000)
// 範例資料模式（不連網）：MOCK=1 node server.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const tpex = process.env.MOCK ? require('./lib/mock') : require('./lib/tpex');
const { getPrices } = process.env.MOCK ? require('./lib/mock') : require('./lib/prices');
const { getConversionPrices } = process.env.MOCK ? require('./lib/mock') : require('./lib/conv');

const PORT = process.env.PORT || 3000;
const CACHE_MS = 10 * 60 * 1000; // 快取 10 分鐘，避免頻繁打 TPEx
const cache = new Map();
const PUBLIC = path.join(__dirname, 'public');

// App 圖示風格：dark（深色看盤，預設）/ diagonal（對角切分）/ mahjong（麻將牌）
// 切換方式：ICON_STYLE=mahjong node server.js
const ICON_STYLES = ['dark', 'diagonal', 'mahjong'];
const ICON_STYLE = ICON_STYLES.includes(process.env.ICON_STYLE) ? process.env.ICON_STYLE : 'dark';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.json': 'application/json; charset=utf-8',
};

async function cached(key, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < CACHE_MS) return hit.v;
  const v = await fn();
  cache.set(key, { t: Date.now(), v });
  return v;
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname === '/api/inst') {
      const date = url.searchParams.get('date') || '';
      const type = url.searchParams.get('type') || 'Daily';
      return send(res, 200, await cached(`inst:${type}:${date}`, () => tpex.getInstTrading(date, type)));
    }
    if (url.pathname === '/api/listed') {
      return send(res, 200, await cached('listed', () => tpex.getNewListings()));
    }
    if (url.pathname === '/api/prices') {
      return send(res, 200, await cached('prices', () => getPrices()));
    }
    if (url.pathname === '/api/conv') {
      return send(res, 200, await cached('conv', () => getConversionPrices()));
    }
    if (url.pathname === '/api/put') {
      return send(res, 200, await cached('put', () => tpex.getPutOptions()));
    }
    // 靜態檔案：public/ 底下（首頁、圖示、manifest）
    let rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname);
    if (/^\/icons\/[^/]+$/.test(rel)) rel = rel.replace('/icons/', `/icons/${ICON_STYLE}/`); // /icons/x.png → 目前風格
    const file = path.normalize(path.join(PUBLIC, rel));
    if (file.startsWith(PUBLIC) && fs.existsSync(file) && fs.statSync(file).isFile()) {
      const type = MIME[path.extname(file)] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': type.startsWith('image') ? 'public, max-age=604800' : 'no-cache' });
      return fs.createReadStream(file).pipe(res);
    }
    send(res, 404, { error: 'not found' });
  } catch (e) {
    console.error(e);
    send(res, 502, { error: e.message });
  }
});

server.listen(PORT, () => {
  console.log(`可轉債系統啟動：http://localhost:${PORT}${process.env.MOCK ? '（範例資料模式）' : ''}｜圖示：${ICON_STYLE}`);
});
