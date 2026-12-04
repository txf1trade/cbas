# 可轉債系統（Node.js）

資料來源：櫃買中心 TPEx。不需要安裝任何套件，Node.js 18 以上即可執行。

| 分頁 | 來源頁面 | API |
| --- | --- | --- |
| 三大法人淨買賣 | statistics-cb/inst-trading/day.html | `POST /www/zh-tw/bond/newCb3itrade` |
| 新上櫃可轉債 | issue/cbond/listed.html | `POST /www/zh-tw/bond/convSearch` |
| 賣回權資料 | issue/cbond/option.html | `POST /www/zh-tw/bond/putProvision` |
| 可轉債收盤價 | 每日行情表 RSta0113（CSV, Big5） | `POST /www/zh-tw/bond/cbDaily` 取檔案路徑 |
| 母股收盤價 | 證交所 / 櫃買 OpenAPI | `openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL`、`tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes` |

## 啟動

```bash
node server.js          # 連 TPEx 抓真實資料
MOCK=1 node server.js   # 範例資料模式（不連網，測試畫面用）
# Windows PowerShell：  $env:MOCK=1; node server.js
```

開啟 http://localhost:3000

## 功能
- **三大法人淨買賣**：日報／週報／月報切換（API 參數 type=Daily / Weekly / Monthly），選日期或月份查詢，顯示外資、投信、自營商、合計的淨買賣張數（紅＝買超、綠＝賣超），上方有各法人合計；可篩選只看買超／賣超、搜尋、點欄位排序。
- **新上櫃可轉債**：精簡顯示公司簡稱、第幾次發行、有無擔保；可篩選掛牌期間（近 7／30／90 天、1 年）、有無擔保，切換最新在上／最舊在上。
- **賣回權資料**：算出距今天數，可篩 30／90 天內將屆、尚未到期，切換最近／最晚到期在上。
- **母股／CB 價**：三個分頁都顯示最近一個交易日的收盤價與漲跌（母股＝可轉債代號前 4 碼）。CB 無成交時以參考價顯示。賣回權頁會標出 CB 價低於賣回價的標的。
- **共用篩選列**（最上方）：CB 價或母股價格區間、有無擔保，三個分頁同時套用；✕ 清除。法人與賣回權的名稱旁標示「有／無」擔保（對照新上櫃清單）。
- 每個查詢快取 10 分鐘，避免頻繁打 TPEx。

## 三大法人 API 端點
已確認端點為 `POST /www/zh-tw/bond/newCb3itrade`（type=Daily, date=YYYY/MM/DD，留空＝最近交易日）。若日後櫃買改名，程式會再嘗試其他名稱並自動偵測，
並從頁面 JS 自動找 `/www/zh-tw/bond/xxx`。若都失敗，畫面會顯示錯誤，請：

1. 用瀏覽器開啟 https://www.tpex.org.tw/zh-tw/bond/info/statistics-cb/inst-trading/day.html
2. F12 → Network → 篩選 Fetch/XHR → 換一個日期
3. 找到 POST 到 `/www/zh-tw/bond/????` 的請求，記下 `????` 和 Payload 欄位
4. 以 `TPEX_INST_CODE=???? node server.js` 啟動

若 Payload 的日期欄位名稱不是 `date`，修改 `lib/tpex.js` 中 `getInstTrading()` 的參數即可。

## 部署到 Vercel
同一份程式可直接部署（`api/` 為 Vercel 函式，`public/` 為網頁；`server.js` 只給本機與 Render 用）。

1. vercel.com → Add New → Project → 匯入 GitHub repo
2. Framework Preset 選 **Other**；Root Directory 依 repo 結構（`server.js` 在子資料夾就填該資料夾）
3. Build / Output 設定不用改（`vercel.json` 已指定），直接 Deploy

`.vercelignore` 讓 Vercel 忽略 `server.js`（否則 Vercel 會把它當成 Node 伺服器入口，`api/` 函式就不會生效）。

`vercel.json` 已設定：
- 函式地區 `sin1`（新加坡，較接近台灣）
- 回應由 Vercel CDN 快取 10 分鐘
- 圖示風格：修改 `rewrites` 中的 `/icons/dark/` 為 `/icons/diagonal/` 或 `/icons/mahjong/`

## 加到手機主畫面
- **iPhone（Safari）**：開啟網址 → 分享 → 加入主畫面
- **Android（Chrome）**：開啟網址 → ⋮ → 加到主畫面／安裝應用程式

### 切換圖示風格
`public/icons/` 有三款，預設 `dark`：

| 設定值 | 風格 |
| --- | --- |
| `dark` | 深色看盤（債青、股紅＋走勢線） |
| `diagonal` | 藍紅對角切分 |
| `mahjong` | 麻將牌 |

```bash
ICON_STYLE=mahjong node server.js
```
Render 部署：在 Environment 加入 `ICON_STYLE` 變數即可。
已加到主畫面的圖示不會自動更新，換風格後需刪除再重新加入。

## 檔案
```
server.js        HTTP 伺服器與 /api/* 路由
lib/tpex.js      TPEx 抓取與解析
lib/prices.js    可轉債與母股收盤價
lib/mock.js      範例資料
public/index.html 前端頁面
```
