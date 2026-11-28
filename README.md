# FinSight AI

用台灣金管會的公開裁處書，查詢銀行裁罰案件、比較已知罰鍰，並下載附官方案件連結的分析報告。介面使用繁體中文，資料庫採 MySQL，AI 摘要採 Gemini。

## 公開試用

[開啟 FinSight AI 銀行裁罰觀測站](https://finsight-tw-bank-cases.sacred-oak-4453.chatgpt.site)

訪客用瀏覽器即可查詢。首頁列出已發布批次的收錄期間、擷取日期與最近一次成功檢查金管會的結果。搜尋機構並選擇日期或違規類型後，可下載符合條件的 CSV。展開「查看原文」能閱讀裁處內容，點「公告」可回到金管會查證。

「分析報告」提供每個已發布版本的固定連結與 Markdown 下載。新報告記錄實際模型；早期展示報告缺少模型識別碼，沿用原始資料並標示此限制。公開站提供案件與歷史報告；受邀訪客還可以用專案提供的 Gemini 額度分析自己的篩選結果。管理者在本機 Streamlit 更新 MySQL 資料及發布批次。[三人試用邀請與紀錄表](docs/visitor-trial.md)

## 受邀訪客的 Gemini 分析

先篩選案件，例如搜尋「合作金庫」。確認按鈕顯示「用 Gemini 分析這 2 筆」，輸入管理者私下提供的邀請碼，再按該按鈕。完成後可直接閱讀、開啟官方來源或下載個人 Markdown。報告保留送出時的案件範圍。訪客報告不會列入公開歷史清單，請在關閉頁面前下載。

每組碼每天 3 份、全站合計 9 份，台北時間午夜重新計算。伺服器在發送給 Gemini 前保留額度，回應顯示剩餘份數。若服務商明確拒絕該次請求，系統可退回額度；發送後逾時或無法確認結果則保留該次額度。網路中斷後用相同邀請碼與篩選條件，在同一分頁手動重試，可用原請求識別碼查詢結果。

### 管理三組試用名額

- 在專案目錄首次執行 `python trial_invites.py init`，將 A、B、C 三組隨機碼存入本機 Git 忽略的 `.env.trial-invites`。用編輯器開啟該檔案，每人私下傳送一組。
- 在既有 Sites 的伺服器端秘密設定中，設定 `GEMINI_API_KEY`、`GEMINI_MODEL`，並將 `python trial_invites.py hashes` 產生的完整 JSON 設為 `INVITE_HASHES`。這三項均標為 secret。公開站僅使用已發布案件、Gemini 和 Sites 的 D1 配額資料庫。
- 停用 A 的指令為 `python trial_invites.py disable A`，更換為 `python trial_invites.py rotate A`。變更後重新產生 hashes、更新 Sites 秘密設定並重新部署，確認新設定生效後再發碼。換碼沿用原名額與當日用量。
- 網站來源位於 `public_site/`。部署沿用既有 hosting manifest 及 D1 的 `DB` 綁定，保留 `drizzle/` 遷移檔。執行 `node public_site/build.mjs` 會把目前的公開資產與 API 組裝成 `dist/server/index.js`，再以 Sites 發布。純靜態預覽只適合查看公開頁面；分析功能需要 Worker 與 D1。

## 作品展示

2026 年 11 月 28 日，FinSight AI 從金管會線上 RSS 匯入公告，依 MySQL 已收錄的案件生成分析報告。本次涵蓋 6 家銀行、7 件裁罰，已知罰鍰合計新臺幣 8,800 萬元。SQL 與 Python 計算各月件數及金額，Gemini 根據彙總結果撰寫摘要；讀者可從報告第五節回到各案的金管會原文。

[閱讀本次 Gemini 分析報告](docs/gemini-report.md) · [查看以官方快照生成的統計報告](docs/sample-report.md)

![銀行裁罰總覽，顯示 7 件裁罰、已知罰鍰總額與各機構比較圖](docs/dashboard.png)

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

## 管理者更新公開站

1. 依上節在本機執行 Agent。選「金管會線上 RSS」時，每次匯入嘗試都會保存台北時間、成功或失敗及成功匯入的新增／更新件數，紀錄在本機 `reports/checks.sqlite3`。模型或報告步驟失敗可獨立重試。首頁的檢查狀態反映最近一次已發布的紀錄，快照日期與裁處期間各自顯示。
2. 成功生成報告時，操作頁列出本次 `reports/drafts/<id>.json` 的精確路徑。草稿保存生成當下使用的案件、資料期間、件數、模型與全文。請核對罰鍰加總、日期、代表案件連結及模型摘要，再選取該份草稿發布。
3. 在專案目錄選擇下列其中一項操作。將範例中的 `<id>` 換成畫面顯示的草稿檔名。指令會準備公開目錄 `public_site/dist/`。

   | 目的 | 管理指令 |
   |---|---|
   | 初次載入隨附快照和兩份既有報告 | `python publish.py bootstrap` |
   | 發布一份核對過的草稿及對應案件 | `python publish.py draft "reports/drafts/<id>.json"` |
   | 只同步 RSS 檢查結果，包括新增 0 或失敗 | `python publish.py status` |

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
| data_loader.py | load_cases 讀取線上或快照，parse_feed 清理案件與單位 | 在快照中核對合作金庫兩案 |
| schema.sql、database.py | 建表、交易式 save_cases、歷史查詢及 monthly_totals 月統計 | 同一快照連跑兩次，第二次新增 0 筆、相同 7 筆 |
| analysis.py | metrics 和 aggregate 計算指標、分組及缺值口徑 | 快照平均罰鍰四捨五入為 12,571,429 元 |
| app.py | Dashboard、Data Explorer 與 Agent 操作頁 | 切換機構並核對圖表和 CSV |
| agent.py | run_agent 串接匯入、統計及報告存檔，commentary 呼叫 Gemini | 報告有生成時間、八個章節、代表案件原文連結 |
| .env.example、requirements.txt | 設定範本及 Python 依賴 | 建立新環境後按上述步驟啟動 |

執行 `python -m unittest discover -s tests` 可離線驗證官方快照、未知金額及日期的處理，以及 Gemini 回應格式的成功與錯誤分支。此測試的模型回應為模擬資料；實際模型品質須用自己的金鑰驗收。
