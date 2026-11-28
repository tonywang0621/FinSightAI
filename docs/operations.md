# 案件同步與報告發布

下列指令皆從專案根目錄執行。

## 線上案件庫與每小時排程（v1.3）

登入後可依機構、裁處日期與類型篩選，再勾選各案或全選查詢結果。CSV 匯出篩選結果；Gemini 分析按下送出當時勾選的案件。前端送出資料版本；若案件已更新，請重新整理並確認。查詢、匯入及發布案件均不消耗 Gemini 用量。

- GitHub Actions 使用預設分支的 `.github/workflows/collect.yml`，每小時第 17 分檢查 RSS，也可在 Actions → FinSight hourly collection → Run workflow 手動補跑。排程可能延遲。公開儲存庫長期無活動時，請在 Actions 重新啟用 workflow。確認標準 runner 的免費額度、D1 用量與執行失敗通知設定。
- 在 Sites 和 GitHub 儲存庫的 Actions secrets 設定相同的隨機 `CASE_SYNC_TOKEN`。此憑證只可呼叫案件同步端點。管理工具另需 `FINSIGHT_SITE_URL`（現有網站的 HTTPS 網址）。請透過環境注入憑證，不要寫入程式或提交至版本庫。
- 首次切換時，在可連線至原 MySQL 的環境執行 `python -m scripts.sync_cases seed`。這會核對並合併本機歷史與已發布案件，相同編號採 MySQL 內容。比對網站件數、總額、識別碼及歷史報告連結後再開啟排程。線上查詢直接讀 D1，日常收集不依賴本機。
- 在已登入瀏覽器中另存網站的 `/published.json` 即可備份案件。要回補備份到空庫，先套用網站資料表，再執行 `python -m scripts.sync_cases seed --backup 路徑/published.json`，核對件數與金額並補跑 RSS。若對現有庫回補，先備份及核對日期，同一識別碼會被傳入版本取代。這份備份只含案件及發布資訊。
- `/api/collection-health` 僅回覆新鮮度，最近三小時內有成功 RSS 紀錄回傳 HTTP 200，否則回傳 503。由收集流程之外的監測讀此網址即可偵測停排。匯入失敗請查 GitHub Actions 執行紀錄與通知，排除來源或憑證問題後手動補跑。

## Windows 本機 MySQL 自動拉取（v1.4）

本機以 HTTPS 向 D1 讀取同一批已發布案件，再依官方案件編號寫入 MySQL。關機期間略過的異動會在下次成功執行時一起補上，保留本機獨有案件及未知金額。網站仍使用原本的 GitHub Actions 排程更新 D1。

1. 完成[本機分析工具手冊](local-analysis.md)中的 MySQL 與 Python 設定。在自己的 Sites 專案將隨機產生的 `CASE_READ_TOKEN` 設為伺服器端秘密並重新部署。在 Windows 專案根目錄的 `.env` 填入相同的 `CASE_READ_TOKEN` 以及正式站的 HTTPS `FINSIGHT_SITE_URL`。此憑證只讀取案件，與寫入 D1 的 `CASE_SYNC_TOKEN` 分開管理。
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

1. 依[本機分析工具手冊](local-analysis.md)執行 Agent。選「金管會線上 RSS」時，每次匯入嘗試都會保存台北時間、成功或失敗及成功匯入的新增／更新件數，紀錄在本機 `reports/checks.sqlite3`。模型或報告步驟失敗可獨立重試。首頁的檢查狀態反映最近一次已發布的紀錄，快照日期與裁處期間各自顯示。
2. 成功生成報告時，操作頁列出本次 `reports/drafts/<id>.json` 的精確路徑。草稿保存生成當下使用的案件、資料期間、件數、模型與全文。請核對罰鍰加總、日期、代表案件連結及模型摘要，再選取該份草稿發布。
3. 在專案目錄選擇下列其中一項操作。將範例中的 `<id>` 換成畫面顯示的草稿檔名。指令會準備公開目錄 `public_site/dist/`。

   | 目的 | 管理指令 |
   |---|---|
   | 初次載入隨附快照和兩份既有報告 | `python -m scripts.publish bootstrap` |
   | 發布一份核對過的草稿及對應案件 | `python -m scripts.publish draft "reports/drafts/<id>.json"` |
   | 只同步 RSS 檢查結果，包括新增 0 或失敗 | `python -m scripts.publish status` |

4. 預覽時可執行 `python -m http.server 8000 --bind 127.0.0.1 --directory public_site/dist`，在瀏覽器開啟 `http://127.0.0.1:8000`。發布會保存獨立 HTML 與 Markdown；再次發布請連同歷史 `dist/reports/` 一起部署，維持舊報告連結。
5. 上線採用 Sites。可在本專案對 Codex 下指令：「使用 Sites 建置 public_site/build.mjs 的 Worker，將 public_site 發布到 public_site/.openai/hosting.json 指定的既有公開站，保留舊報告網址。」部署完成後，透過公開網址核對首頁的批次與時間。本機資料庫帳密與 Gemini 金鑰僅供管理流程使用。
