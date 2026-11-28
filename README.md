# FinSight AI

用台灣金管會的公開裁處書，查詢銀行裁罰案件、比較已知罰鍰，並下載附官方案件連結的分析報告。正式站以 D1 保存案件，Gemini 依使用者選取的案件產生報告。本機 Streamlit 工具另支援 MySQL。

## 從 Git clone 啟動同款網站

需要 Git、Node.js 22.12 以上與 npm。下列指令適用於 Ubuntu，在本機啟動與正式站相同的介面。第一次安裝套件需要網路。

```bash
git clone https://github.com/tonywang0621/FinSightAI.git
cd FinSightAI
npm ci
cp .dev.vars.example .dev.vars
```

用文字編輯器開啟專案根目錄的 `.dev.vars`，在 `SITE_PASSWORD=` 後填自己的登入密碼。要使用 AI 報告時，再填自己的 `GEMINI_API_KEY` 與可使用的 `GEMINI_MODEL`。Windows PowerShell 的複製指令是 `Copy-Item .dev.vars.example .dev.vars`。

```bash
npm run dev
```

若出現套用本機資料表的提示，輸入 Y。在瀏覽器開啟 http://localhost:8787，以剛設定的密碼登入。第一次啟動使用 Git 內附的 **7 筆官方快照**；搜尋「合作金庫」可核對 2 件、合計 1,800 萬元。瀏覽、篩選和下載 CSV 可直接試用。用 Ctrl+C 停止，之後在同一目錄再執行 `npm run dev`。本機 D1 狀態保存在已被 Git 忽略的 `.wrangler/`。[Cloudflare 本機 D1 說明](https://developers.cloudflare.com/d1/best-practices/local-development/)

### 接手完整歷史案件與排程

1. 若接手既有服務，由管理者登入原站並另存 `/published.json` 作為交接當天的案件備份。Git clone 只包含展示快照。訪客工作階段及私人分析報告不包含在這份案件備份中。
2. 匯入本機時，先在 `.dev.vars` 設定自己的 `CASE_SYNC_TOKEN` 並重新啟動。另一個終端機在專案目錄使用 Python 虛擬環境安裝 `python -m pip install requests`。設定環境變數 `FINSIGHT_SITE_URL=http://localhost:8787` 與相同的 `CASE_SYNC_TOKEN`（Ubuntu 用 `export`，PowerShell 用 `$env:名稱 = "值"`）。執行 `python -m scripts.sync_cases seed --backup "/path/to/published.json"`；只需要展示資料時可改用 `python -m scripts.sync_cases snapshot`。第一次初始化後，執行 `python -m scripts.sync_cases rss` 可手動檢查官方 RSS。匯入後重新整理網站，比對件數、日期與金額。
3. 如需另建公開站，在自己的 Sites 帳號建立新專案，以其專案 ID 取代自己副本中 `public_site/.openai/hosting.json` 的原站 ID，保留 D1 綁定 `DB`。設定同名的四個伺服器環境值，再建置、發布 Worker（見下方部署說明）。把上一步的網址換成新站 HTTPS 網址及相對應的憑證，將案件備份匯入新站。正式交接原站則由既有管理者先授權。
4. 自動排程需在接手方擁有管理權的 GitHub 儲存庫（例如 fork）啟用 Actions。在 Settings → Secrets and variables → Actions 設定 **Variable** `FINSIGHT_SITE_URL` 為自己的公開站網址，以及 **Secret** `CASE_SYNC_TOKEN` 為新站的同步憑證。先手動 Run workflow 驗證，再核對網站最近成功檢查時間。只在本機執行的使用者可以略過排程。

## 網站使用方式

[開啟 FinSight AI 銀行裁罰觀測站](https://finsight-tw-bank-cases.sacred-oak-4453.chatgpt.site)

訪客先用管理者提供的通行密碼進入網站。首頁列出已發布批次的收錄期間、擷取日期與最近一次成功檢查金管會的結果。搜尋機構並選擇日期或違規類型後，可下載符合條件的 CSV。展開「查看原文」能閱讀裁處內容，點「公告」可回到金管會查證。

「本次登入的分析報告」列出目前工作階段產生的報告，可閱讀、下載與刪除。線上案件由 GitHub Actions 同步到 D1。

## 通行密碼與 Gemini 分析

開啟網站、輸入共用密碼後即可查案件與使用 Agent。搜尋「合作金庫」，核對分析按鈕顯示的選取件數後送出。下載的 Markdown 對應送出當時的案件。FinSight 不設每日報告份數上限，Gemini 使用專案的金鑰與供應商配額。分析失敗時會在畫面顯示原因。

一次解鎖的工作階段最長七天。登出、逾期或管理者更換密碼後，需要再次輸入。使用者沒有個人帳號，分析結果依瀏覽器工作階段隔離，不會列入共用報告。請於離開前下載。

### 管理者更換通行密碼

在既有 Sites 專案的伺服器端秘密設定中，將 `SITE_PASSWORD` 換成新值並重新部署，然後私下告知使用者。密碼區分大小寫。保留 `GEMINI_API_KEY`、`GEMINI_MODEL` 及 D1 的 `DB` 綁定。D1 保存工作階段摘要和分析執行紀錄，網站不建立會員資料表。通行密碼、瀏覽器 Cookie 和 Gemini 金鑰請勿提交至 Git。

網站來源位於 `public_site/`。在專案根目錄執行 `node public_site/build.mjs` 組裝 Worker，再以 Sites 發布。純靜態預覽只用於管理者本機檢查。對外部署須使用 Worker，才能保護資料檔、報告下載及分析 API。

## 作品展示

2026 年 11 月 28 日，FinSight AI 從金管會線上 RSS 匯入公告，依 MySQL 已收錄的案件生成分析報告。本次涵蓋 6 家銀行、7 件裁罰，已知罰鍰合計新臺幣 8,800 萬元。SQL 與 Python 計算各月件數及金額，Gemini 根據彙總結果撰寫摘要；讀者可從報告第五節回到各案的金管會原文。

[閱讀本次 Gemini 分析報告](docs/gemini-report.md) · [查看以官方快照生成的統計報告](docs/sample-report.md)

## Windows 快速展示

1. 安裝 Windows 版 Python 3.11 或 3.12（含 Python Launcher，本機驗收使用 3.11.5）。在專案目錄雙擊 `啟動FinSight.cmd`。首次啟動會建立專用環境並安裝套件，需要網路。若命令視窗顯示 Streamlit 的 `Email:` 提示，可直接按 Enter 繼續。
2. 瀏覽器開啟後，在 **Dashboard** 選「隨附官方快照」。可核對 7 件公告、6 家銀行、已知罰鍰合計 NT$88,000,000。選合作金庫商業銀行後，應為 2 件、NT$18,000,000。
3. 在 **Data Explorer** 搜尋「合作金庫」，檢視原文、開啟官方公告或下載兩筆 CSV。下載保留案件編號與來源連結。
4. 要示範歷史資料更新與自動報告，依下節設定 MySQL。要示範 AI 文字分析，再填入自己的模型金鑰。

已有 Conda 或正在使用 VS Code，可用同一個 Python 環境在專案目錄執行：

```powershell
python -m pip install -r requirements.txt
python -m streamlit run app.py --server.address 127.0.0.1
```

## 啟用 MySQL 與報告

在 Windows 安裝並啟動 MySQL Server 8.x。用 MySQL Workbench 以管理帳號連線到本機，在 SQL 分頁執行以下初始化語句。將範例密碼換成自己的密碼。

```sql
CREATE DATABASE IF NOT EXISTS finsight CHARACTER SET utf8mb4;
CREATE USER IF NOT EXISTS 'finsight'@'localhost' IDENTIFIED BY '請更換為本機專用密碼';
GRANT CREATE, SELECT, INSERT, UPDATE ON finsight.* TO 'finsight'@'localhost';
```

在 PowerShell 執行 `Copy-Item .env.example .env`（首次設定），在 VS Code 開啟 `.env` 並填入 MYSQL_PASSWORD。資料庫主機預設 127.0.0.1、連接埠 3306。程式第一次連線會建立資料表；若已經有同名帳號，請使用該帳號現有的密碼。

要生成 AI 分析，可在 [Google AI Studio](https://aistudio.google.com/apikey) 建立金鑰。將金鑰填入 GEMINI_API_KEY，將帳戶可使用且支援 generateContent 的模型 ID 填入 GEMINI_MODEL。儲存後重新啟動 Streamlit。`.env` 只供本機使用，已列入 Git 忽略規則。

在 **AI Analysis Agent** 選「金管會線上 RSS」或「隨附官方快照」，按「執行 Analysis Agent」。介面會顯示新增、更新與相同筆數。再到 Dashboard 選「MySQL 歷史庫」即可看累積結果。勾選「使用 Gemini 撰寫分析」會將已算好的指標、各月彙總與三則官方案件標題和連結送給 Gemini。未勾選時產出清楚標示的統計報告。

報告儲存於 `reports/latest_report.md`，可從網頁下載。模型呼叫失敗時，已成功提交的案件仍在資料庫，前一次成功報告仍可下載。修正金鑰或模型設定後可以重跑。連線錯誤請先核對 MySQL 服務、主機、埠號、帳密及資料庫名稱；官方來源暫時無法連線時，可手動選用隨附快照。

### 在報告頁測試其他 Gemini 模型

1. 在 **AI Analysis Agent** 勾選「使用 Gemini 撰寫分析」，展開「測試其他模型」。
2. 點「查詢候選模型」，從 Google 回傳的清單選擇一個模型，再點「測試報告格式」。這一步會使用一次 API 請求，檢查模型能否以 JSON 回傳摘要、趨勢、法遵議題及後續研究方向。
3. 通過後，在「本次報告模型」選取標有「已通過測試」的模型，再按「執行 Analysis Agent」生成報告。若測試逾時或達到配額限制，頁面會顯示錯誤，可繼續使用專案預設模型。

## 線上案件庫與每小時排程（v1.3）

登入後可依機構、裁處日期與類型篩選，再勾選各案或全選查詢結果。CSV 匯出篩選結果；Gemini 分析按下送出當時勾選的案件。前端送出資料版本；若案件已更新，請重新整理並確認。查詢、匯入及發布案件均不消耗 Gemini 用量。

- GitHub Actions 使用預設分支的 `.github/workflows/collect.yml`，每小時第 17 分檢查 RSS，也可在 Actions → FinSight hourly collection → Run workflow 手動補跑。排程可能延遲。公開儲存庫長期無活動時，請在 Actions 重新啟用 workflow。確認標準 runner 的免費額度、D1 用量與執行失敗通知設定。
- 在 Sites 和 GitHub 儲存庫的 Actions secrets 設定相同的隨機 `CASE_SYNC_TOKEN`。此憑證只可呼叫案件同步端點。管理工具另需 `FINSIGHT_SITE_URL`（現有網站的 HTTPS 網址）。請透過環境注入憑證，不要寫入程式或提交至版本庫。
- 首次切換時，在可連線至原 MySQL 的環境執行 `python -m scripts.sync_cases seed`。這會核對並合併本機歷史與已發布案件，相同編號採 MySQL 內容。比對網站件數、總額、識別碼及歷史報告連結後再開啟排程。線上查詢直接讀 D1，日常收集不依賴本機。
- 在已登入瀏覽器中另存網站的 `/published.json` 即可備份案件。要回補備份到空庫，先套用網站資料表，再執行 `python -m scripts.sync_cases seed --backup 路徑/published.json`，核對件數與金額並補跑 RSS。若對現有庫回補，先備份及核對日期，同一識別碼會被傳入版本取代。這份備份只含案件及發布資訊。
- `/api/collection-health` 僅回覆新鮮度，最近三小時內有成功 RSS 紀錄回傳 HTTP 200，否則回傳 503。由收集流程之外的監測讀此網址即可偵測停排。匯入失敗請查 GitHub Actions 執行紀錄與通知，排除來源或憑證問題後手動補跑。

## Windows 本機 MySQL 自動拉取（v1.4）

本機以 HTTPS 向 D1 讀取同一批已發布案件，再依官方案件編號寫入 MySQL。關機期間略過的異動會在下次成功執行時一起補上，保留本機獨有案件及未知金額。網站仍使用原本的 GitHub Actions 排程更新 D1。

1. 完成上方 MySQL 與 Python 設定。在自己的 Sites 專案將隨機產生的 `CASE_READ_TOKEN` 設為伺服器端秘密並重新部署。在 Windows 專案根目錄的 `.env` 填入相同的 `CASE_READ_TOKEN` 以及正式站的 HTTPS `FINSIGHT_SITE_URL`。此憑證只讀取案件，與寫入 D1 的 `CASE_SYNC_TOKEN` 分開管理。
2. 在專案目錄用 PowerShell 手動驗證 `.\env\Scripts\python.exe -m scripts.pull_cases`。再跑一次，來源資料相同時應顯示 `added=0 updated=0`。
3. 以同一 Windows 使用者開啟系統管理員 PowerShell，執行下列安裝命令。預設使用專案內的 Windows Python；其他環境可在腳本後加 `-PythonPath "完整路徑\python.exe"`。

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install_mysql_task.ps1
```

工作名稱為 `FinSight-MySQL-Sync`，安裝後先執行一次，此後每次開機及每小時觸發。失敗後每五分鐘重試，最多三次，之後仍可由下一次排程補跑。排程使用本機帳號及本機路徑；搬移專案後請重新安裝。執行紀錄位於 `reports/mysql-sync.sqlite3`。

```powershell
.\env\Scripts\python.exe -m scripts.pull_cases --status
Get-ScheduledTaskInfo -TaskName FinSight-MySQL-Sync
Start-ScheduledTask -TaskName FinSight-MySQL-Sync
Disable-ScheduledTask -TaskName FinSight-MySQL-Sync
```

## 管理者發布歷史報告

1. 依上節在本機執行 Agent。選「金管會線上 RSS」時，每次匯入嘗試都會保存台北時間、成功或失敗及成功匯入的新增／更新件數，紀錄在本機 `reports/checks.sqlite3`。模型或報告步驟失敗可獨立重試。首頁的檢查狀態反映最近一次已發布的紀錄，快照日期與裁處期間各自顯示。
2. 成功生成報告時，操作頁列出本次 `reports/drafts/<id>.json` 的精確路徑。草稿保存生成當下使用的案件、資料期間、件數、模型與全文。請核對罰鍰加總、日期、代表案件連結及模型摘要，再選取該份草稿發布。
3. 在專案目錄選擇下列其中一項操作。將範例中的 `<id>` 換成畫面顯示的草稿檔名。指令會準備公開目錄 `public_site/dist/`。

   | 目的 | 管理指令 |
   |---|---|
   | 初次載入隨附快照和兩份既有報告 | `python -m scripts.publish bootstrap` |
   | 發布一份核對過的草稿及對應案件 | `python -m scripts.publish draft "reports/drafts/<id>.json"` |
   | 只同步 RSS 檢查結果，包括新增 0 或失敗 | `python -m scripts.publish status` |

4. 預覽時可執行 `python -m http.server 8000 --bind 127.0.0.1 --directory public_site/dist`，在瀏覽器開啟 `http://127.0.0.1:8000`。發布會保存獨立 HTML 與 Markdown；再次發布請連同歷史 `dist/reports/` 一起部署，維持舊報告連結。
5. 上線採用 Sites。可在本專案對 Codex 下指令：「使用 Sites 建置 public_site/build.mjs 的 Worker，將 public_site 發布到 public_site/.openai/hosting.json 指定的既有公開站，保留舊報告網址。」部署完成後，透過公開網址核對首頁的批次與時間。本機資料庫帳密與 Gemini 金鑰僅供管理流程使用。

## 資料與統計口徑

資料由金融監督管理委員會提供，不定期更新，採政府資料開放授權條款第 1 版。專案保留原始 XML 快照，於 2026-11-28 擷取。當次 RSS 回傳 10 則跨產業公告，其中 7 則有可辨識的受處分銀行。這批案件的裁處日期為 2025-12-18 至 2026-08-17。RSS 是滾動公告，歷史庫的涵蓋期間取決於已匯入的批次。[資料集](https://data.gov.tw/dataset/10292) · [官方 XML](https://www.fsc.gov.tw/RSS/Messages?language=chinese&serno=201202290003) · [授權條款](https://data.gov.tw/license)

- 以官方連結的 dataserno 作為公告唯一鍵，以裁處書受處分人辨識銀行。每筆代表一則公告。欄位格式不符的銀行可能未被收錄。
- 從裁處書發文日期換算西元日期。罰鍰採用標題中可明確辨識的單一裁處金額並換算為新臺幣元。金額不明或處分文字複雜時留空。案件總數包含這些案件，總額與平均僅計入金額已知案件。
- 月份依裁處書日期彙總。缺日期案件仍計入整體件數，但不納入月報或日期篩選。圖表僅呈現有收錄案件的月份。
- 官方分類代碼按原樣保存。系統另以標題關鍵字依序指派單一研究分類，無匹配時標為未分類。比較圖呈現收錄樣本，無法據以判定機構整體風險。
- 代表案件依最近裁處日期排序。SQL 和 Python 負責統計，模型只根據彙總與案件文字整理研究摘要。

## 檔案與驗收

| 檔案 | 主要職責 | 快速驗收 |
|---|---|---|
| finsight/data_loader.py | load_cases 讀取線上或快照，parse_feed 清理案件與單位 | 在快照中核對合作金庫兩案 |
| schema.sql、finsight/database.py | 建表、交易式 save_cases、歷史查詢及 monthly_totals 月統計 | 同一快照連跑兩次，第二次新增 0 筆、相同 7 筆 |
| finsight/analysis.py | metrics 和 aggregate 計算指標、分組及缺值口徑 | 快照平均罰鍰四捨五入為 12,571,429 元 |
| scripts/ | 案件拉取、雲端匯入與歷史報告發布工具 | 以上方模組指令執行 |
| app.py | Dashboard、Data Explorer 與 Agent 操作頁 | 切換機構並核對圖表和 CSV |
| finsight/agent.py | run_agent 串接匯入、統計及報告存檔，commentary 呼叫 Gemini | 報告有生成時間、八個章節、代表案件原文連結 |
| .env.example、requirements.txt | 設定範本及 Python 依賴 | 建立新環境後按上述步驟啟動 |

執行 `python -m unittest discover -s tests` 可離線驗證官方快照、未知金額及日期的處理，以及 Gemini 回應格式的成功與錯誤分支。此測試的模型回應為模擬資料；實際模型品質須用自己的金鑰驗收。
