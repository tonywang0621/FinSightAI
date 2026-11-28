# FinSight AI

用台灣金管會的公開裁處書，查詢銀行裁罰案件、比較已知罰鍰，並下載附官方案件連結的分析報告。介面使用繁體中文，資料庫採 MySQL，AI 摘要採 Gemini。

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
