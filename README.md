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
3. 如需另建公開站，在自己的 Sites 帳號建立新專案，以其專案 ID 取代自己副本中 `public_site/.openai/hosting.json` 的原站 ID，保留 D1 綁定 `DB`。設定同名的四個伺服器環境值，再建置、發布 Worker（見下方「管理者更換通行密碼」）。把上一步的網址換成新站 HTTPS 網址及相對應的憑證，將案件備份匯入新站。正式交接原站則由既有管理者先授權。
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

## 專案目錄

| 位置 | 用途 |
|---|---|
| `public_site/` | 線上網站、分析 API 與 D1 資料庫遷移 |
| `app.py`、`finsight/` | 本機 Streamlit 入口、案件解析、統計與 Gemini 分析 |
| `database/mysql/`、`data/` | 本機 MySQL 建表 SQL 與隨附的官方資料快照 |
| `scripts/`、`.github/workflows/` | 同步與發布工具、Windows 排程安裝及 GitHub Actions |
| `docs/` | 操作手冊與範例報告 |
| `reports/` | 本機執行產生的報告、草稿與同步紀錄 |
| `tests/` | Python 與網站自動測試 |
| `prompt/` | 本機保存的歷版需求文件 |

[Windows 本機分析、MySQL 與 Gemini 設定](docs/local-analysis.md) · [雲端排程、MySQL 自動同步與歷史報告發布](docs/operations.md)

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
| database/mysql/schema.sql、finsight/database.py | 建表、交易式 save_cases、歷史查詢及 monthly_totals 月統計 | 同一快照連跑兩次，第二次新增 0 筆、相同 7 筆 |
| finsight/analysis.py | metrics 和 aggregate 計算指標、分組及缺值口徑 | 快照平均罰鍰四捨五入為 12,571,429 元 |
| scripts/ | 案件拉取、雲端匯入與歷史報告發布工具 | 以上方模組指令執行 |
| app.py | Dashboard、Data Explorer 與 Agent 操作頁 | 切換機構並核對圖表和 CSV |
| finsight/agent.py | run_agent 串接匯入、統計及報告存檔，commentary 呼叫 Gemini | 報告有生成時間、八個章節、代表案件原文連結 |
| .env.example、requirements.txt | 設定範本及 Python 依賴 | 建立新環境後按上述步驟啟動 |

執行 `python -m unittest discover -s tests` 可離線驗證官方快照、未知金額及日期的處理，以及 Gemini 回應格式的成功與錯誤分支。此測試的模型回應為模擬資料；實際模型品質須用自己的金鑰驗收。
