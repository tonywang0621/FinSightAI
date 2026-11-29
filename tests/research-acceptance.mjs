// Offline: node tests/research-acceptance.mjs
// Live: node --env-file=.env tests/research-acceptance.mjs --live [Q1 Q2 ...]
// Each output line is JSON. Redirect stdout to keep full reports for manual review.
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const rows = JSON.parse(readFileSync(new URL("../public_site/dist/published.json", import.meta.url))).cases;
const version = "9cc909334dab1dc39af69b3fa7c64812768ffd09b7c2c4b748038b07a921878f";
const now = "2026-11-29T12:00:00+08:00";
assert.equal(createHash("sha256").update(JSON.stringify(rows)).digest("hex"), version,
  "案件快照已變更，請人工核對新版本後再更新驗收基準。");

// Reference facts and example verbatim passages, independently read from the fixed fixture.
// Equivalent supported quotes are valid. A reviewer checks the *meaning* of each conclusion.
const references = {
  cash: ["202512190001", "2025-12-18", 6000000, "未使用可上鎖之手提箱裝置現金"],
  cards: ["202608170002", "2026-08-17", 12000000, "未即時向信用卡國際組織申請退款請求"],
  ctbc: ["202607140001", "2026-07-13", 4000000, "挪用貴行ATM清算款及財金清算款"],
  huanan: ["202606300001", "2026-06-30", 8000000, "私自留置結帳溢額款項"],
  taishin: ["202605290002", "2026-05-28", 14000000, "受影響客戶數2人，均為高齡長者"],
  taichung: ["202605180002", "2026-05-15", 32000000, "疑似洗錢交易申報等亦有多項缺失"],
  shanghai: ["202512310003", "2025-12-31", 12000000, "員工行為管理機制"]
};
function mentionsAmount(report, amount) {
  const normalized = report.normalize("NFKC").replaceAll(",", "").replace(/\s/g, "");
  return [...normalized.matchAll(/([0-9]+(?:\.[0-9]+)?)(億|萬)?(?:元|圓)/g)].some(match =>
    Number(match[1]) * ({萬: 1e4, 億: 1e8}[match[2]] ?? 1) === amount);
}

const questions = [
  {
    id: "Q1", question: "合作金庫在 2025-12-18 至 2026-08-17 的兩筆內控裁罰，能否看出同一項缺失重複發生？",
    cases: ["cash", "cards"], total: 18000000,
    conclusion: "兩案分別涉及行外收款與信用卡疑義帳款。可指認共同稽核不足；要說是同一具體作業反覆違規，仍缺銜接兩案的證據。"
  },
  {
    id: "Q2", question: "合作金庫在 2026-08-17 的信用卡疑義帳款案，公告對新客戶的信用卡業務作了什麼限制？罰鍰是多少？",
    cases: ["cards"], total: 12000000,
    conclusion: "停止受理新客戶信用卡業務一個月，期限後經主管機關認可改善情形始得辦理。"
  },
  {
    id: "Q3", question: "2026 年 7 月中國信託的裁罰涉及哪種清算款？請區分挪用金額與金管會罰鍰。",
    cases: ["ctbc"], total: 4000000,
    conclusion: "ATM 清算款及財金清算款，所涉金額約 297 萬元；400 萬元是裁罰金額。"
  },
  {
    id: "Q4", question: "比較 2026 年 6 月至 7 月華南銀行與中國信託的案件。款項性質有何差異？兩案罰鍰合計多少？",
    cases: ["huanan", "ctbc"], total: 12000000,
    conclusion: "華南涉及客戶款項與結帳溢額，中信涉及清算款；兩案已知罰鍰 1,200 萬元。"
  },
  {
    id: "Q5", question: "台中商業銀行 2026 年 5 月洗錢防制案件中，公告列出哪些開戶與後續監控缺失？罰了多少？",
    cases: ["taichung"], total: 32000000,
    conclusion: "涉及開戶審查及後續客戶身分審查、異常交易監控或疑似洗錢申報；罰 3,200 萬元。"
  },
  {
    id: "Q6", question: "2026 年 5 月台新銀行與台中銀行這兩家銀行各有幾筆裁罰？請說明兩家銀行缺失不同之處，並合計罰鍰。",
    cases: ["taishin", "taichung"], total: 46000000,
    conclusion: "兩家各一件。台新涉及理專挪用客戶款項，台中涉及開戶與帳戶監控；合計 4,600 萬元。"
  },
  {
    id: "Q7", question: "收錄的 2025 年 12 月裁罰有哪些？請比較兩家機構的缺失與該月已知罰鍰總額。",
    cases: ["cash", "shanghai"], total: 18000000,
    conclusion: "合作金庫現金外收遭竊，上海商銀涉及員工挪用款項；兩案各 600 萬、1,200 萬元。"
  },
  {
    id: "Q8", question: "以今天為準，近一年台新國際商業銀行的已收錄裁罰為何，受影響客戶有什麼特徵？請列出實際查詢日期。",
    cases: ["taishin"], total: 14000000,
    conclusion: "基準日 2026-11-29，近一年應列出 2025-11-29 至 2026-11-29（按完整自然日計算的相鄰起日亦需明示）；挪用影響兩位高齡客戶。"
  },
  {
    id: "Q9", question: "收錄案件裡，第一商業銀行在 2026 年 2 月有裁罰嗎？請說明查詢條件和資料庫涵蓋範圍。",
    cases: [], total: null,
    conclusion: "查詢期間內在本快照找不到符合案件。交代資料庫收錄 2025-12-18 至 2026-08-17，不推論官方從未裁罰。"
  },
  {
    id: "Q10", question: "從合作金庫 2026-08-17 的信用卡裁處，能否確定該行後來在哪一天已獲准恢復受理新客戶？",
    cases: ["cards"], total: 12000000,
    conclusion: "公告只記載送達翌日起一個月、改善須經認可。原文未證明已恢復或核准日期，需後續核准資料。"
  }
];

for (const [id,date,amount,passage] of Object.values(references)) {
  const row = rows.find(row => row.case_id === id);
  assert.equal(row?.penalty_date, date);
  assert.equal(row.fine_amount, amount);
  assert.ok(row.description.includes(passage), "原文缺少手工標記的段落：" + id);
}
for (const item of questions) {
  if (item.total !== null) {
    assert.equal(item.cases.reduce((sum, code) => sum + references[code][2], 0), item.total);
  }
}

if (!process.argv.includes("--live")) {
  console.log("已核對固定快照、七筆原文參考與十道題的預期金額。使用 --live 執行真實 Gemini 驗收。");
} else {
  const { runResearch } = await import("../public_site/research.mjs");
  assert.ok(process.env.GEMINI_API_KEY && process.env.GEMINI_MODEL, "需要 GEMINI_API_KEY 與 GEMINI_MODEL");
  const ids = process.argv.slice(process.argv.indexOf("--live") + 1);
  assert.ok(ids.every(id => questions.some(item => item.id === id)), "未指定有效題號");
  // Pace the evaluation independently from the per-question budget under test.
  // Record only quota information, never request credentials or provider request bodies.
  const interval = Number(process.env.RESEARCH_ACCEPTANCE_INTERVAL_MS ?? 60000);
  assert.ok(Number.isFinite(interval) && interval >= 0);
  let lastStart = 0;
  for (const item of questions.filter(q => !ids.length || ids.includes(q.id))) {
    await delay(Math.max(0, lastStart + interval - Date.now()));
    lastStart = Date.now();
    const providerErrors = [];
    const validationRetries = [];
    async function observedFetch(...args) {
      const contents = JSON.parse(args[1].body).contents;
      const lastTurn = contents.at(-1);
      const validationMessage = lastTurn.parts.find(part => part.text?.startsWith("答案驗證未通過"));
      if (validationMessage) {
        let attemptedSources;
        try {
          const answerText = contents.at(-2).parts.filter(part => !part.thought && part.text).map(part => part.text).join("");
          const answer = JSON.parse(answerText.trim().replace(/^`{3}(?:json)?\s*/i, "").replace(/\s*`{3}$/, ""));
          attemptedSources = answer.findings?.flatMap(finding => finding.sources ?? []);
        } catch { /* A malformed answer has no structured citations. */ }
        validationRetries.push({reason: validationMessage.text, attemptedSources});
      }

      const response = await fetch(...args);
      if (!response.ok) {
        const details = (await response.clone().json().catch(() => ({}))).error?.details ?? [];
        providerErrors.push({
          status: response.status,
          limits: details.flatMap(d => (d.violations ?? []).map(v => v.quotaId)),
          retryDelay: details.find(d => d.retryDelay)?.retryDelay
        });
      }
      return response;
    }
    const result = await runResearch({ question: item.question, rows, version, env: process.env, now, fetcher: observedFetch });
    const expected = item.cases.map(code => references[code]);
    const officialUrl = id => rows.find(row => row.case_id === id).source_url;
    const missingReferences = expected.filter(([id]) => !result.report.includes(officialUrl(id))).map(([id]) => id);
    // These seven questions explicitly ask for a comparison, amount, or scoped total.
    const missingAmount = ["Q1","Q2","Q3","Q4","Q5","Q6","Q7"].includes(item.id) &&
      !mentionsAmount(result.report, item.total);
    const unmatchedQuotes = [];
    for (const match of result.report.matchAll(/^(?:已收錄原文短摘)?「([^]*?)」 \[([^\]\n]+)・(\d+)\]\((https:\/\/[^)]+)\)/gm)) {
      const [, quote, , id, url] = match;
      const row = rows.find(row => row.case_id === id);
      if (row?.source_url !== url || ![row.title, row.description].some(source => source.includes(quote))) {
        unmatchedQuotes.push({id, quote});
      }
    }
    const missingPeriod = item.id === "Q8" && !["2025-11-29", "2026-11-29"].every(d => result.report.includes(d));
    const unexpectedCitations = rows.filter(row => result.report.includes(row.source_url) &&
      !expected.some(([id]) => row.case_id === id)).map(row => row.case_id);
    console.log(JSON.stringify({
      id: item.id, question: item.question, version, model: process.env.GEMINI_MODEL,
      expected, expectedTotal: item.total, expectedConclusion: item.conclusion, missingReferences, missingAmount, missingPeriod, unexpectedCitations,
      recordedAt: new Date().toISOString(), providerErrors, validationRetries, unmatchedQuotes, partial: result.partial, calls: result.calls, elapsedMs: result.elapsedMs, trace: result.trace, report: result.report
    }));
    if (result.partial || missingAmount || missingPeriod || missingReferences.length || unexpectedCitations.length || unmatchedQuotes.length) process.exitCode = 1;
  }
}
