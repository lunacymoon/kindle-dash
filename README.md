# Kindle 電子紙日曆＋天氣看板

Kindle 基本款第 10 代（序號 G090WF，6 吋 600×800，167 ppi）一天刷新 4 次，顯示日曆和決定穿搭用的天氣預報。所有運算在伺服器端完成：產出一張 600×800 的 8-bit 灰階 PNG，Kindle 只負責下載後全刷顯示。

## 目錄

| 路徑 | 內容 |
|---|---|
| `config.json` | 地區、三個時間點、降雨格、穿搭門檻、今天／明天的切換時刻 |
| `src/` | 資料邏輯：時間（固定 Asia/Taipei）、氣象署解析與快取、假日、農曆、穿搭提示、產圖 |
| `template/` | 版面：`layout.js`（HTML）＋ `style.css`；改版只動這裡 |
| `data/*.csv` | 人事行政總處辦公日曆表（2026、2027），每年新增一份 |
| `test/` | 單元測試；`fixtures/cwa-061-sample.json` 是依氣象署格式做的**假資料** |
| `.github/workflows/render.yml` | GitHub Actions 每小時產出 48 小時內每個刷新時刻的 `dash-MMDD-HHMM.png`，發佈到 GitHub Pages |
| `kindle/kindledash/` | Kindle 端程式，複製到 Kindle 根目錄 |
| `kindle/documents/日曆天氣看板.sh` | 書庫裡的啟動按鈕（scriptlet），複製到 Kindle 的 `documents/` |
| `src/serve.js` | 在家裡網路提供圖片給 Kindle（本機部署用） |

## 本機產圖

```bash
npm install
npx playwright install chromium-headless-shell
npm test

# 用假資料、指定時刻
node src/cli.js --now 2026-12-16T17:50 --weather test/fixtures/cwa-061-sample.json --out out/dash.png

# 用氣象署 API（授權碼只放環境變數）
CWA_API_KEY=... node src/cli.js --out out/dash.png
CWA_API_KEY=... node src/cli.js --slots --out out/dash.png   # 一次產 48 小時內的 dash-MMDD-HHMM.png
```

參數：`--now`（臺北時間）、`--weather`（本地 JSON 代替 API）、`--out`、`--html`（另存 HTML 方便除錯）、`--no-weather`。

容錯：API 重試 3 次 → 失敗就用 `cache/weather-last.json`，右上角標「天氣資料為 hh:mm 版本」→ 沒有快取時天氣區顯示「天氣資料暫時無法取得」，日曆照常顯示。

## 部署到 GitHub（Actions ＋ Pages）

1. 建一個 **public** repo（免費方案的 Pages 需要 public），推上這個資料夾。
2. Settings → Secrets and variables → Actions，新增：
   - `CWA_API_KEY`：氣象署開放資料授權碼
   - `IMAGE_PATH`：不易猜到的路徑，例如 `openssl rand -hex 16` 的輸出
3. Settings → Pages → Source 選 **GitHub Actions**。
4. Actions → render → Run workflow 先手動跑一次。圖片網址：`https://<帳號>.github.io/<repo>/<IMAGE_PATH>/dash.png`（`dash.conf` 填這個；Kindle 會自動改抓當天該時刻的 `dash-MMDD-HHMM.png`，找不到就保留舊畫面並顯示更新失敗，不會顯示別天的圖）。
   GitHub 的排程實測會延遲到 4 小時甚至漏跑，所以改成每小時跑、每次預先產好兩天份的圖，任一次成功就夠撐兩天。瀏覽器用 lockfile 裡的 playwright-core 安裝，避免新版 Playwright 發布後版本對不上。

目前部署：`lunacymoon/kindle-dash`，`IMAGE_PATH` 只存在 repo secret 和本機 `.env`。

GitHub 的排程可能延遲幾分鐘到十幾分鐘。產圖邏輯不怕延遲：今天／明天看的是「預計顯示時刻」。但如果 Kindle 06:00 醒來時新圖還沒產出，就會顯示上一張圖。若常發生，改用常開的設備跑 cron。

## 本機部署（家裡網路）

```bash
node src/serve.js --port 8080   # 只回應 GET /dash.png
```

`dash.conf` 的 `IMAGE_URL` 設成 `http://<Mac 的區網 IP>:8080/dash.png`。產圖仍需排程在每次刷新前 10 分鐘跑 `node src/cli.js --out out/dash.png`，且 Mac 要醒著、IP 要固定。

## Kindle 端（需要先越獄）

1. 越獄：韌體 5.18.1 用 SpiderCat（kindlemodding.org）。越獄前先塞滿儲存空間避免自動更新；越獄後更新會自動被擋，再刪掉填充檔。新越獄不支援 KUAL，改用 scriptlet。
2. 編輯 `kindle/kindledash/dash.conf` 的 `IMAGE_URL`。
3. Kindle 接上 Mac 會出現在 Finder。把 `kindle/kindledash` 複製到 Kindle 根目錄，`kindle/documents/日曆天氣看板.sh` 複製到 Kindle 的 `documents/`。複製後刪掉 macOS 產生的 `._*` 檔（`dot_clean` 或 `find … -name '._*' -delete`），否則書庫會多出壞掉的項目。
4. 退出、拔線（接充電器可以），在書庫點「日曆天氣看板」。

看板執行時會關掉系統 UI（所以沒有狀態列和螢幕保護）。**要離開看板，請按住電源鍵直到螢幕變黑、出現開機畫面才放開**（約 10 秒以上；放太早只會把 Kindle 叫醒並立即更新一次）；重開機後不會自動啟動看板。有 SSH 時也可以執行 `/mnt/us/kindledash/bin/stop.sh`。

提示小圖（「更新失敗 06:00」「電量不足」）由 `npm run kindle-assets` 產生，因為 Kindle 的 `eips` 不支援中文。

紀錄檔：Kindle 上的 `kindledash/log.txt`。

### 實測狀態

- 已確認（2026-12-16）：scriptlet 啟動、關閉系統 UI、Wi-Fi 連線、下載、全刷顯示、休眠後由 RTC 準時喚醒（17:45 啟動 → 18:00:23 下載）。
- 已實測：從 GitHub Pages 用 HTTPS 下載（另附 `cacert.pem` 根憑證包備用，失敗時紀錄檔會寫出 curl 錯誤代碼）、按電源鍵提早喚醒時立即更新。
- 待確認：低電量提示、連續數天沒有漏刷。

## iPhone 鎖定畫面

`--slots` 也會替 `config.phone.times`（06:00、18:00）產出 `phone-MMDD-HHMM.png`（1179×2556，版面在 `template/phone.js`）。
iPhone 用「捷徑」的特定時間自動化下載當天的圖並設成鎖定畫面：早上抓 `phone-0600.png`（今天），傍晚抓 `phone-1800.png`（明天）；這兩個固定網址是 24 小時內那一次的複本。
