// 訪客分析只使用目前發布的資料。D1 的單一 INSERT 決定誰能呼叫模型。
const PERSONAL = 3;
const SITE = 9;
const UUID = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const HEADERS = {"content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff"};
const reply = (status, data) => new Response(JSON.stringify(data), {status, headers: HEADERS});
const fail = (status, error, quota = {}) => reply(status, {error, ...quota});
const taipeiDay = (ms) => new Date(ms + 8 * 3600000).toISOString().slice(0, 10);

async function findSlot(code, config) {
  const slots = JSON.parse(config);
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
  const hash = Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2, "0")).join("");
  return ["A", "B", "C"].find(slot => slots[slot] === hash);
}

async function balance(db, slot, now) {
  const row = await db.prepare(`SELECT COUNT(*) AS siteUsed,
    COUNT(CASE WHEN slot = ? THEN 1 END) AS personalUsed
    FROM visitor_analysis WHERE quota_day = ? AND charged = 1`).bind(slot, taipeiDay(now)).first();
  return {remaining: PERSONAL - row.personalUsed, siteRemaining: SITE - row.siteUsed};
}

function cached(row, selection, quota, now) {
  if (row.case_ids !== selection) return fail(409, "這個請求編號已使用，請重新確認案件範圍。", quota);
  if (row.status === 200) return reply(200, {report: row.result, ...quota});
  if (row.status === 202) {
    const stale = now - row.started_ms > 100000;
    return fail(409, stale ? "先前的處理未能確認結果，該次額度已保留。" : "此請求正在處理中，該次額度已保留。", quota);
  }
  return fail(row.status, row.result, quota);
}

class ProviderError extends Error {
  constructor(message, charged = 1) {
    super(message);
    this.charged = charged;
  }
}

async function generate(env, rows, now) {
  const facts = rows.map(({case_id, penalty_date, institution, title, fine_amount, violation_type}) =>
    ({case_id, penalty_date, institution, title, fine_amount, violation_type}));
  const known = rows.filter(r => Number.isSafeInteger(r.fine_amount));
  const amount = known.reduce((n, r) => n + r.fine_amount, 0);
  const dates = rows.map(r => r.penalty_date).filter(Boolean).sort();
  const range = dates.length ? dates[0] + " 至 " + dates.at(-1) : "未提供";
  const evidence = {案件數: rows.length, 金額已知件數: known.length, 已知總額: known.length ? amount : null, 裁處期間: range, 案件: facts};
  const answer = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + env.GEMINI_MODEL + ":generateContent", {
    method: "POST", headers: {"content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY},
    signal: AbortSignal.timeout(55000),
    body: JSON.stringify({
      systemInstruction: {parts: [{text: "依提供的裁罰案件與統計，用繁體中文寫摘要、法遵議題、資料限制。只依提供的證據，避免推論整體銀行風險或新增法律依據。輸出 JSON，summary、issues、limitations 各是一段文字。"}]},
      contents: [{role: "user", parts: [{text: JSON.stringify(evidence)}]}],
      generationConfig: {responseMimeType: "application/json"}
    })
  });
  if (!answer.ok) {
    if ([400,401,403,404,429].includes(answer.status)) throw new ProviderError("Gemini 拒絕這次請求，該次試用額度已退回。", 0);
    throw new ProviderError("Gemini 未確認完成分析，該次額度已保留。");
  }
  const data = await answer.json();
  const parts = data.candidates?.[0]?.content?.parts || [];
  const notes = JSON.parse(parts.filter(p => !p.thought).map(p => p.text || "").join(""));
  if (!["summary","issues","limitations"].every(k => typeof notes[k] === "string" && notes[k].trim())) {
    throw new ProviderError("Gemini 回傳的報告不完整，該次額度已保留。");
  }
  const money = n => n.toLocaleString("zh-TW") + " 元";
  const officials = rows.map(r => "- [" + r.institution + "・" + (r.penalty_date || "日期未提供") + "・" + r.case_id + "](" + r.source_url + ")　" +
    (Number.isSafeInteger(r.fine_amount) ? money(r.fine_amount) : "金額未提供"));
  return ["# 訪客銀行裁罰分析", "生成時間：" + new Date(now).toISOString() + "（UTC）",
    "使用模型：" + (data.modelVersion || env.GEMINI_MODEL), "裁處期間：" + range,
    "本次範圍：" + [...new Set(rows.map(r => r.institution))].join("、") + "，共 " + rows.length + " 件",
    "已知罰鍰合計：" + (known.length ? money(amount) : "未提供") + "（金額已知 " + known.length + " 件）",
    "## 摘要", notes.summary, "## 法遵議題", notes.issues, "## 資料限制", notes.limitations,
    "## 本次案件與官方公告", officials.join("\n")].join("\n\n");
}

export async function handleAnalysis(request, env, cases) {
  try {
    return await analyze(request, env, cases);
  } catch {
    return fail(503, "分析服務暫時無法確認結果。請保留原請求編號再查詢。");
  }
}

async function analyze(request, env, cases) {
  if (request.method !== "POST") return fail(405, "請使用分析表單送出請求。");
  if (!request.headers.get("content-type")?.startsWith("application/json")) return fail(415, "請求格式須為 JSON。");
  const requestId = request.headers.get("Idempotency-Key");
  if (!UUID.test(requestId || "")) return fail(400, "請求缺少有效的請求編號。");
  if (!env.INVITE_HASHES || !env.DB || !env.GEMINI_API_KEY || !/^[\w.-]+$/.test(env.GEMINI_MODEL || "")) {
    return fail(503, "訪客分析尚未完成服務設定。");
  }
  let body;
  try {
    if (Number(request.headers.get("content-length")) > 64000) return fail(413, "請求過大。");
    const raw = await request.text();
    if (raw.length > 64000) return fail(413, "請求過大。");
    body = JSON.parse(raw);
  } catch {return fail(400, "請求格式有誤。");}
  const code = body?.inviteCode;
  if (typeof code !== "string" || !code.trim() || code.length > 256) return fail(403, "請輸入有效的邀請碼。");
  const slot = await findSlot(code.trim(), env.INVITE_HASHES);
  if (!slot) return fail(403, "邀請碼無效或已停用。");
  const now = Date.now();
  const db = env.DB.withSession ? env.DB.withSession("first-primary") : env.DB;
  const ids = body.caseIds;
  if (!Array.isArray(ids) || !ids.length || !ids.every(s => typeof s === "string" && s.length <= 80)) {
    return fail(400, "請選取有效案件。", await balance(db, slot, now));
  }
  const selected = [...new Set(ids)].sort();
  const selection = JSON.stringify(selected);
  const lookup = db.prepare("SELECT * FROM visitor_analysis WHERE slot=? AND request_id=?").bind(slot, requestId);
  const prior = await lookup.first();
  if (prior) return cached(prior, selection, await balance(db, slot, now), now);
  const index = new Map(cases.map(r => [r.case_id,r]));
  if (selected.some(id => !index.has(id))) return fail(400, "案件清單已變更，請重新篩選。", await balance(db, slot, now));
  const day = taipeiDay(now);
  const reserved = await db.prepare(`INSERT INTO visitor_analysis(slot,request_id,case_ids,quota_day,started_ms)
    SELECT ?,?,?,?,? WHERE
    (SELECT COUNT(*) FROM visitor_analysis WHERE quota_day=? AND slot=? AND charged=1) < ?
    AND (SELECT COUNT(*) FROM visitor_analysis WHERE quota_day=? AND charged=1) < ?
    ON CONFLICT(slot,request_id) DO NOTHING`).bind(slot,requestId,selection,day,now,day,slot,PERSONAL,day,SITE).run();
  if (!reserved.meta.changes) {
    const existing = await lookup.first();
    const quota = await balance(db, slot, Date.now());
    if (existing) return cached(existing, selection, quota, Date.now());
    return fail(429, quota.siteRemaining === 0 ? "全站今日試用額度已用完。" : "此邀請碼今日額度已用完。", quota);
  }
  let result, status = 200, charged = 1;
  try {
    result = await generate(env, selected.map(id => index.get(id)), Date.now());
  } catch (error) {
    status = 502;
    if (error instanceof ProviderError) {
      result = error.message;
      charged = error.charged;
    } else {
      result = "模型逾時或未回傳完整結果，該次額度已保留。";
    }
  }
  await db.prepare("UPDATE visitor_analysis SET status=?,result=?,charged=? WHERE slot=? AND request_id=?")
    .bind(status,result,charged,slot,requestId).run();
  const quota = await balance(db, slot, Date.now());
  return status === 200 ? reply(200,{report: result,...quota}) : fail(status,result,quota);
}
