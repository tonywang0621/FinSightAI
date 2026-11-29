# FinSight 部署與維護手冊

第一次接手，建議先在自己的電腦成功查到一筆案件，再動正式站。依你的任務選起點：

| 你的任務 | 要做哪幾節 |
|---|---|
| 把網站跑起來，看看功能 | 第 1 節 |
| 建立一個有自己網址、密碼和資料庫的新站 | 第 1～4 節，依序做 |
| 接手已經運作的站 | 第 2 節取得權限，再做第 4 節的手動檢查 |
| 在 Windows 保存一份 MySQL 資料或使用本機分析工具 | 第 5 節 |
| 排查錯誤、換密碼或發布歷史報告 | 第 6 節 |

**先認識資料怎麼走。** GitHub Actions 每小時檢查金管會公告，把案件交給網站寫入雲端資料庫 D1。訪客查的是這個案件庫，按下「分析」或「開始研究」時會呼叫 Gemini。Windows 可以另外從網站拉一份資料到 MySQL，電腦關機時網站照常運作。

## 1. 在自己的電腦試跑

**準備工具。** 安裝 Git 與 Node.js 22.12 以上版本（含 npm）。在 Ubuntu 終端機或 Windows PowerShell 分別輸入 `git --version`、`node --version`、`npm --version`，三個指令都應顯示版本。

**下載程式。** 已經有專案的話，直接開啟裡面有 `package.json` 的資料夾，從 `npm ci` 開始。後面的指令也都在這個資料夾執行。

```sh
git clone https://github.com/tonywang0621/FinSightAI.git
cd FinSightAI
npm ci
```

**設定登入密碼。** 第一次設定時，用下列其中一行複製範本。若已有 `.dev.vars`，直接開啟編輯，以保留既有設定。

| 環境 | 指令 |
|---|---|
| Ubuntu | `cp .dev.vars.example .dev.vars` |
| Windows PowerShell | `Copy-Item .dev.vars.example .dev.vars` |

用文字編輯器開啟 `.dev.vars`，在 `SITE_PASSWORD=` 後面填入自訂密碼並存檔。要試 AI 報告，再填 `GEMINI_API_KEY` 與這把金鑰可用的 `GEMINI_MODEL`。金鑰可在 [Google AI Studio](https://aistudio.google.com/apikey) 建立。

**啟動與驗收。** 執行以下指令。如果終端機詢問是否套用本機資料表，輸入 `Y`。

```sh
npm run dev
```

開啟 [本機網站](http://localhost:8787)，用剛設定的密碼登入。在全新環境搜尋「合作金庫」，隨附快照應有 **2 件、已知罰鍰共 1,800 萬元**。下載 CSV 可核對這兩筆。若已設定 Gemini，再勾一筆案件產生報告。

**驗收自主研究。** 在「自主研究」直接問「合作金庫在 2025-12-18 至 2026-08-17 的兩筆內控裁罰，能否看出同一項缺失重複發生？」應看到兩份官方公告及已知罰鍰合計 1,800 萬元。研究須使用支援 function calling 的 Gemini 模型。報告末尾可核對查過的條件、工具次數及耗時。供應商中斷或研究達到上限時，報告會交代已完成的部分。登入後可在「本次登入的分析報告」重新開啟或下載。

每題最多呼叫 Gemini 8 次、執行 30 次工具或等待 85 秒。這是每次提問的研究預算。測量包含等待供應商重試的時間；若報告標示「尚未完成全部判斷」，可先查閱已取得的證據，再縮小問題範圍。

固定快照的十題基準可用 `node tests/research-acceptance.mjs` 檢查。要比對真實回答，在設定專案金鑰和模型後執行 `node --env-file=.env tests/research-acceptance.mjs --live Q1`（可替換題號）。這會消耗 Gemini 用量。

試用時讓終端機保持開啟。按 `Ctrl+C` 可停止；下次啟動或改完 `.dev.vars` 後，再執行 `npm run dev`。

## 2. 部署正式站或接手原站

正式站需要三項權限：可部署網站的 Sites 專案、可管理 Actions 的 GitHub 儲存庫，以及可使用 Gemini API 的 Google 專案。接手時，請原管理者授予新維護者權限，金鑰透過私密管道交接。

1. **確認要發布到哪個站。** 接手原站時，請原管理者確認正式網址和 `public_site/.openai/hosting.json` 裡的 `project_id`。另開新站時，在自己的 Sites 帳號建立新專案，只在自己的副本填入新 ID。保留 `"d1": "DB"`，這是網站用來找到自己資料庫的名稱。
2. **填入下表設定。** 在目標 Sites 專案設定伺服器端環境值。正式站和本機各自設定；密碼、金鑰及權杖都要留在秘密設定裡。
3. **建置並發布。** 在專案根目錄執行 `node public_site/build.mjs`。成功後會產生 `public_site/dist/server/index.js`。使用已連上該 Sites 帳號的 Codex，在此專案送出下面的部署要求。
4. **從訪客角度驗收。** 用無痕視窗開啟部署回傳的 HTTPS 網址。先看到密碼頁，輸入通行密碼後可查案件。勾選一筆產生報告，確認可以下載。新站接著做第 3 節；接手原站先核對既有案件數和收錄期間。

| Sites 設定名稱 | 值從哪裡來、誰會用到 |
|---|---|
| `SITE_PASSWORD` | 管理者自訂，提供給訪客登入 |
| `GEMINI_API_KEY`、`GEMINI_MODEL` | 使用接手方的 Google 金鑰與該帳戶可用的模型名稱，供網站產生報告 |
| `CASE_SYNC_TOKEN` | 管理者用密碼管理器產生的隨機字串。匯入工具及 GitHub Actions 使用同一個值寫入案件 |
| `CASE_READ_TOKEN` | 需要 Windows 同步時，再產生另一個隨機字串。只給讀取案件的電腦使用 |

可直接交給 Codex 的部署要求（先將括號換成目標專案 ID）：

> 使用 Sites 將 FinSight 發布到專案〔專案 ID〕。以 public_site 為部署目錄，使用 build.mjs 產生的 Worker，綁定 D1 為 DB，套用 public_site/drizzle 的資料表遷移，保留歷史報告及伺服器端環境設定。這個站要供持有通行密碼的人從外部開啟。完成後請提供網址與部署結果。

## 3. 首次匯入案件

**只在新站或還原資料時做。** 全新網站即使能查到 7 筆展示案件，也要先完成一次匯入，排程才會接受後續 RSS 更新。正常接手同一個站，沿用既有 D1 即可。

1. **選資料來源。** 要保留歷史，先登入原站，在同一瀏覽器開啟「原站網址加上 `/published.json`」，另存為 `published.json`。記下首頁件數與日期供比對。這份檔案保存案件及發布資訊，私人報告請使用者另行下載。純展示可直接使用隨附快照。
2. **準備匯入工具。** 以下以 Ubuntu Bash 為例，需要 Python 3 與 venv。在專案資料夾執行下列指令，把網址換成**接收資料的新站**。輸入部署時設定的寫入權杖，畫面會隱藏輸入。

```bash
python3 -m venv ~/finsight-sync-env
source ~/finsight-sync-env/bin/activate
python -m pip install requests
export FINSIGHT_SITE_URL='https://你的新站網址'
read -rsp '輸入 CASE_SYNC_TOKEN：' CASE_SYNC_TOKEN
echo
export CASE_SYNC_TOKEN
```

3. **以下擇一執行。** 如要回補已有資料的站，先備份目標站，因為相同案件編號會依匯入內容更新。

| 手上有的資料 | 匯入指令 |
|---|---|
| 原站的案件備份 | `python -m scripts.sync_cases seed --backup "/實際存放路徑/published.json"` |
| 只需要隨附的展示案件 | `python -m scripts.sync_cases snapshot` |
| 歷史資料在本機 MySQL | 在已完成第 5 節、有 MySQL 連線設定及完整 Python 套件的環境執行 `python -m scripts.sync_cases seed`，並在該終端機設定上述網址與寫入權杖 |

4. **核對。** 指令成功會印出一筆批次紀錄。重新整理網站，核對案件數、收錄期間與一筆熟悉的案件。接著執行 `python -m scripts.sync_cases rss`，確認首頁的最近成功檢查時間有更新。完成後可執行 `unset CASE_SYNC_TOKEN` 清除這個終端機的權杖。

## 4. 開啟 GitHub 每小時更新

1. 在接手方管理的 GitHub 儲存庫開啟 **Settings → Secrets and variables → Actions**。
2. 到 **Variables** 新增 `FINSIGHT_SITE_URL`，值是正式站 HTTPS 網址。再到 **Secrets** 新增 `CASE_SYNC_TOKEN`，值必須與該站的寫入權杖一致。
3. 開啟 **Actions → FinSight hourly collection → Run workflow**，選預設分支執行。若是剛 fork 的儲存庫，先啟用 Actions。
4. 點進這次執行，確認 **collect** 成功完成，再回首頁看最近成功檢查時間。新增 0 筆也可能是成功，表示這次查過且沒有新案。

之後排程設定在每小時第 17 分執行，GitHub 有時會延後。平常可開啟「正式網址加上 `/api/collection-health`」：看到 `{"fresh":true}`，表示最近三小時內成功檢查過 RSS。

## 5. 選用：在 Windows 留一份 MySQL 資料

**準備資料庫。** 安裝並啟動 MySQL Server 8.x，另安裝含 Python Launcher 的 Windows Python 3.11 或 3.12。用 MySQL Workbench 或 MySQL CLI 以管理者身分執行以下 SQL。先把引號中的密碼換成自己的值；已有同名帳號就使用它原本的密碼。

```sql
CREATE DATABASE IF NOT EXISTS finsight CHARACTER SET utf8mb4;
CREATE USER IF NOT EXISTS 'finsight'@'localhost' IDENTIFIED BY '換成本機資料庫密碼';
GRANT CREATE, SELECT, INSERT, UPDATE ON finsight.* TO 'finsight'@'localhost';
```

**準備程式。** 在專案資料夾開啟 PowerShell。第一次建立環境與設定檔時執行以下指令；已有 `env` 或 `.env` 就略過對應的建立或複製步驟。

```powershell
py -3 -m venv env
.\env\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
```

開啟 `.env`，填入 `MYSQL_PASSWORD`（剛才的資料庫密碼）、`FINSIGHT_SITE_URL`（正式站 HTTPS 網址）和 `CASE_READ_TOKEN`（第 2 節的唯讀權杖）。預設使用本機 3306 埠、資料庫與帳號名稱均為 `finsight`。

**先手動同步。** 執行下列指令。程式會自行建表，並列出新增、修改與相同的筆數。連跑兩次，若網站資料相同，第二次應出現 `added=0 updated=0`。

```powershell
.\env\Scripts\python.exe -m scripts.pull_cases
```

**再開啟排程。** 使用同一 Windows 帳號，以系統管理員身分開啟 PowerShell，切回專案資料夾後執行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\install_mysql_task.ps1
Get-ScheduledTaskInfo -TaskName FinSight-MySQL-Sync
.\env\Scripts\python.exe -m scripts.pull_cases --status
```

安裝後會先跑一次，完成可在 `LastTaskResult` 看到 `0`，並在 `Last success` 看到本次時間。之後每次開機和每小時同步，關機期間的更新會在下次成功時補上。失敗時每五分鐘重試，最多三次。搬移專案後需重新安裝排程。

**想看本機分析畫面？** 雙擊 `啟動FinSight.cmd`。在 Dashboard 選「MySQL 歷史庫」可看累積資料。若要在本機產生 AI 報告，在 `.env` 填自己的 Gemini 金鑰與模型，重新啟動後到 **AI Analysis Agent** 執行。「測試其他模型」可查詢候選模型並實際測試報告格式。最近一份報告存於 `reports/latest_report.md`。

## 6. 日常維護與排錯

| 遇到的情況 | 先做什麼 |
|---|---|
| 要更換訪客密碼 | 更新 Sites 的 `SITE_PASSWORD`，重新部署，再私下通知使用者。原有登入會失效。 |
| 網站能查案件，AI 分析失敗 | 查看畫面錯誤。核對目標站的 Gemini 金鑰、模型名稱與該專案的可用配額；修正設定並重新部署後，用一筆案件重試。 |
| GitHub 工作被略過或同步回傳 403 | 被略過先看 Actions **Variables** 是否有站台網址；403 則核對 **Secrets** 的寫入權杖是否與該站一致。修正後手動補跑。 |
| 首次 RSS 同步回傳 409 | 確認指令指向正確的新站，先完成第 3 節的首次匯入。若訊息為「請重新取得最新批次」，重跑 RSS 即可。 |
| 健康檢查回傳 503 | 到 Actions 查看最近的執行時間和失敗步驟。確認排程已啟用，手動補跑並再次檢查。 |
| Windows 同步失敗 | 執行第 5 節的 `--status` 看最近錯誤。403 查唯讀權杖；MySQL 連線錯誤查本機服務、連接埠和 `.env` 帳密。 |
| 要暫停或恢復 Windows 同步 | 在系統管理員 PowerShell 執行 `Disable-ScheduledTask -TaskName FinSight-MySQL-Sync`。恢復用 `Enable-ScheduledTask`，立即補跑用 `Start-ScheduledTask`，兩者都加上同一個 `-TaskName FinSight-MySQL-Sync`。 |

**發布管理者核對過的歷史報告。** 訪客的私人分析在網站內即可下載。若要發布本機產生的歷史報告，先從本機 Agent 複製當次 `reports/drafts/` 草稿路徑，核對日期、金額及官方連結，再用專案 Python 執行：

```powershell
.\env\Scripts\python.exe -m scripts.publish draft "reports/drafts/換成實際草稿檔名.json"
```

這一步會準備網站檔案。保留 `public_site/dist/reports/` 下的歷史檔案，再依第 2 節建置並發布，最後用原有報告連結驗收。只更新本機收集檢查紀錄時使用 `python -m scripts.publish status`；從隨附快照建立兩份範例報告時使用 `python -m scripts.publish bootstrap`。
