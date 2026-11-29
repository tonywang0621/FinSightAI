import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runResearch } from "../public_site/research.mjs";

const env = { GEMINI_MODEL: "fixture", GEMINI_API_KEY: "test" };
const rows = JSON.parse(readFileSync(new URL("../public_site/dist/published.json", import.meta.url))).cases;
const card = rows.find((r) => r.case_id === "202608170002");
const call = (name, args) => ({ functionCall: { name, args } });
const final = (text, sources) => ({
  text: JSON.stringify({ findings: [{ text, sources }], limitations: "限於本庫。" })
});

function scripted(rounds, options = {}) {
  const sent = [];
  const fetcher = async (_url, request) => {
    sent.push(JSON.parse(request.body));
    assert.ok(rounds.length, "多出預期的模型呼叫");
    return Response.json({ candidates: [{ content: { role: "model", parts: rounds.shift() } }] });
  };
  return { sent, result: runResearch({ env, rows, version: "fixed", question: "指定案件", fetcher, ...options }) };
}

test("引文逐字核對、工具參數驗證及未知罰鍰", async () => {
  const { result, sent } = scripted(
    [
      [
        call("search_cases", { institution: "合作金庫", from: "2026-02-30" }),
        call("read_cases", { ids: [card.case_id] })
      ],
      [call("search_cases", { institution: "合作金庫" })],
      [call("case_stats", { ids: [card.case_id] }), call("read_cases", { ids: [card.case_id] })],
      [final("不實引文", [{ id: card.case_id, quote: "沒有這個段落" }])],
      [final("此案涉及信用卡疑義帳款。", [{ id: card.case_id, ref: "未即時向信用卡國際組織申請退款請求" }])]
    ],
    { rows: [{ ...card, fine_amount: null }] }
  );
  const data = await result;
  assert.equal(data.partial, false);
  assert.equal(data.calls, 5);
  assert.equal(data.trace.filter((step) => step.error).length, 2);
  assert.match(data.report, /已知金額 0 件，已知罰鍰合計 未提供/);
  assert.ok(data.report.includes(card.source_url));
  assert.ok(!data.report.includes("不實引文"));
  assert.ok(JSON.stringify(sent.at(-1)).includes("答案驗證未通過"));
});

test("達到模型呼叫上限時保留查詢、證據與進度", async () => {
  const { result } = scripted(
    [[call("search_cases", { institution: "合作金庫" })], [call("read_cases", { ids: [card.case_id] })]],
    { maxCalls: 2 }
  );
  const data = await result;
  assert.equal(data.calls, 2);
  assert.equal(data.partial, true);
  assert.ok(data.report.includes(card.source_url));
  assert.match(data.report, /## 已取得的證據/);
  assert.match(data.report, /工具 2 次/);
});

test("無匹配紀錄會列出查過的期間及資料庫涵蓋範圍", async () => {
  const { result } = scripted([
    [call("search_cases", { institution: "第一銀行", from: "2024-01-01", until: "2024-12-31" })],
    [final("在本次查詢範圍查無案件。", [])]
  ]);
  const data = await result;
  assert.equal(data.partial, false);
  assert.match(data.report, /2024-01-01.*2024-12-31.*符合 0 件/);
  assert.match(data.report, /收錄期間 2025-12-18 至 2026-08-17/);
});

test("問句的期間套用至查詢與統計，俗稱可匹配機構全名", async () => {
  for (const [question, expectedFrom] of [
    ["近一年華南銀行的裁罰", "2025-11-29"],
    ["華南銀行 2026-06-01 至 2026-08-01 的裁罰", "2026-06-01"]
  ]) {
    const { result } = scripted([[call("search_cases", { institution: "華南銀行" })]], {
      question,
      now: "2026-11-29T00:00:00+08:00",
      maxCalls: 1
    });
    const data = await result;
    assert.equal(data.trace[0].args.from, expectedFrom);
    assert.equal(data.trace[0].count, 1);
    assert.match(data.report, /已找到、尚待核對/);
  }
});

test("數字與引文不一致時不保存為已驗證結論", async () => {
  const quote = "未即時向信用卡國際組織申請退款請求";
  const { result } = scripted([
    [call("search_cases", { institution: "合作金庫" })],
    [call("read_cases", { ids: [card.case_id] }), call("case_stats", { ids: [card.case_id] })],
    [final("該案罰鍰為 999 萬元。", [{ id: card.case_id, quote }])],
    [final("該案罰鍰為 1,200 萬元。", [{ id: card.case_id, quote }])]
  ]);
  const data = await result;
  assert.equal(data.partial, false);
  assert.equal(data.calls, 4);
  assert.ok(!data.report.includes("999 萬元"));
});

test("時間預算耗盡時停止呼叫，並交代未完成事項", async () => {
  const { result } = scripted([], { timeoutMs: 0 });
  const data = await result;
  assert.equal(data.calls, 0);
  assert.equal(data.partial, true);
  assert.match(data.report, /上限|預算/);
  assert.match(data.report, /研究限制/);
});

test("跨行統計去重，閱讀兩案時保留相同缺失的小標", async () => {
  const { result, sent } = scripted([
    [
      call("search_cases", {
        institutions: ["台新銀行", "台中銀行", "台新銀行"],
        from: "2026-05-01",
        until: "2026-05-31"
      }),
      call("case_stats", { institutions: ["台新銀行", "台中銀行", "台新銀行"] })
    ],
    [call("search_cases", { institution: "合作金庫" })],
    [call("read_cases", { ids: ["202512190001", "202608170002"] })],
    [
      final("兩案均指出稽核機制缺失。", [
        { id: "202608170002", quote: "未建立妥適之內部稽核機制" },
        { id: "202512190001", quote: "未建立妥適之內部稽核機制" }
      ])
    ]
  ]);
  const data = await result;
  assert.equal(data.partial, false);
  assert.match(data.report, /46,000,000 元/);
  assert.equal(data.trace[0].count, 2);
  const read = sent.at(-1).contents.at(-1).parts[0].functionResponse.response;
  assert.ok(read.commonHeadings.some((h) => h.quote === "未建立妥適之內部稽核機制" && h.ids.length === 2));
});

test("可用已讀段落編號引文，並由伺服器還原原句", async () => {
  const ref = "1";
  const { result, sent } = scripted([
    [call("search_cases", { institution: "合作金庫" })],
    [call("read_cases", { ids: [card.case_id] }), call("case_stats", { ids: [card.case_id] })],
    [final("此案指出內部稽核機制有缺失。", [{ id: card.case_id, ref }])]
  ]);
  const data = await result;
  assert.equal(data.partial, false);
  const passage = sent.at(-1).contents.at(-1).parts[0].functionResponse.response.cases[0].passages[0];
  assert.equal(passage.ref, ref);
  assert.ok(card.description.includes(passage.quote));
  assert.ok(data.report.includes("「" + passage.quote + "」"));
});
