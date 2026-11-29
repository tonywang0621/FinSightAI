# FinSight AI 銀行裁罰觀測站

看到某家銀行被金管會裁罰，你可能會想：這家銀行以前也出過類似的問題嗎？FinSight 整理金管會的公開裁處書，讓你查歷年紀錄、比較同業，並回到官方公告核對原因。

[開啟 FinSight 觀測站](https://finsight-tw-bank-cases.sacred-oak-4453.chatgpt.site)（使用管理者提供的通行密碼）

[![FinSight AI 操作示範：輸入銀行名稱、設定裁處日期、按下 Gemini 分析，閱讀產生的報告](docs/images/case-search-and-analysis.gif)](https://finsight-tw-bank-cases.sacred-oak-4453.chatgpt.site)

這次示範從 207 筆案件開始。輸入「合作金庫」後剩下 6 筆，再把裁處期間設為 2025-12-18 至 2026-08-17，就能看到其中兩筆內部控制裁罰。接著按下 Gemini 分析，比較兩案的缺失。

[閱讀合作金庫裁罰分析](docs/cooperative-bank-analysis.pdf) · [查看網站全頁截圖](docs/images/bank-case-comparison.png)

## 從銀行裁罰紀錄可以查什麼？

📚 **從一個問題開始研究**

在「自主研究」輸入銀行、期間和想釐清的問題。Gemini 會查找案件、閱讀裁處內容，並在判斷旁列出原文短摘與官方連結。報告會列出實際查詢範圍，方便核對。

🔎 **回看一家銀行的紀錄**

例如搜尋「合作金庫」，依日期查看歷次裁罰，核對每次的罰鍰及金管會指出的缺失。

⚖️ **找同業的類似案件**

選定期間與違規類型，比較哪些銀行曾受處分。每筆案件都附官方公告，方便對照裁處理由。

📝 **為下一場法說會做準備**

勾選想追蹤的案件，交給 Gemini 整理成可下載的報告。想自己做比較，也能將搜尋結果匯出為 CSV，在試算表中加上筆記。

首頁可查看案件收錄期間與最近檢查時間。[金管會資料集](https://data.gov.tw/dataset/10292) · [資料授權](https://data.gov.tw/license)

[部署與維護手冊](docs/operations.md)
