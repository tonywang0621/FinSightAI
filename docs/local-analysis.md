# 本機分析工具

下列指令皆從專案根目錄執行。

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
