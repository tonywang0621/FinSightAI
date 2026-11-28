const historyFields = ["case_id","institution","penalty_date","fine_amount","violation_type","title","description","source_url","official_category"];

function normalizeCase(row) {
  if (!row || !/^\d{8,20}$/.test(row.case_id) || typeof row.case_id !== "string") throw Error();
  const url = new URL(row.source_url);
  if (url.origin !== "https://www.fsc.gov.tw" || url.searchParams.get("dataserno") !== row.case_id) throw Error();
  if (row.fine_amount !== null && !(Number.isSafeInteger(row.fine_amount) && row.fine_amount >= 0)) throw Error();
  if (row.penalty_date !== null && !/^\d{4}-\d{2}-\d{2}$/.test(row.penalty_date)) throw Error();
  for (const k of ["institution","title","description","violation_type","source_url","official_category"]) {
    if (typeof row[k] !== "string" || (!row[k] && k !== "official_category")) throw Error();
  }
  return Object.fromEntries(historyFields.map(k => [k,row[k]]));
}

async function handleSync(request, env) {
  if (request.method !== "POST") return fail(405,"請使用 POST。");
  if (!await matchesPassword(request.headers.get("Authorization")?.replace(/^Bearer /,""),env.CASE_SYNC_TOKEN)) return fail(403,"同步驗證失敗。");
  let input, rows;
  try {
    input = await request.json();
    if (!["seed","rss","failed"].includes(input.kind) || !/^[\w.-]{1,100}$/.test(input.id) ||
        typeof input.time !== "string" || new Date(input.time).toISOString() !== input.time ||
        !Array.isArray(input.rows) || input.kind === "failed" && input.rows.length) throw Error();
    rows = input.rows.map(normalizeCase);
    if (new Set(rows.map(row => row.case_id)).size !== rows.length) throw Error();
  } catch { return fail(400,"案件批次格式錯誤。"); }
  const db = env.DB;
  const payload = JSON.stringify(rows);
  const prior = await db.prepare("SELECT * FROM collection_runs WHERE run_id=?").bind(input.id).first();
  if (prior) return reply(200,prior);
  if (input.kind === "rss" && !await db.prepare("SELECT 1 FROM collection_runs WHERE kind='seed' LIMIT 1").first()) {
    return fail(409,"請先匯入歷史案件，再啟用排程。");
  }
  const statements = [];
  // Reject late batches inside the same transaction so an older correction cannot overwrite a newer one.
  const insertRun = db.prepare(`INSERT INTO collection_runs
    SELECT ?,?,?,count(*) FILTER (WHERE h.case_id IS NULL),count(*) FILTER (WHERE h.payload != j.value)
    FROM json_each(?) j LEFT JOIN case_history h ON h.case_id=json_extract(j.value,'$.case_id')
    HAVING NOT EXISTS (SELECT 1 FROM collection_runs WHERE kind!='failed' AND checked_at>=? AND ?!='failed')`);
  statements.push(insertRun.bind(input.id,input.time,input.kind,payload,input.time,input.kind));
  statements.push(db.prepare(`INSERT INTO case_history SELECT json_extract(value,'$.case_id'),value FROM json_each(?)
    WHERE EXISTS (SELECT 1 FROM collection_runs WHERE run_id=?) ON CONFLICT(case_id) DO UPDATE SET payload=excluded.payload
    WHERE case_history.payload!=excluded.payload`).bind(payload,input.id));
  statements.push(db.prepare("SELECT * FROM collection_runs WHERE run_id=?").bind(input.id));
  const result = await db.batch(statements);
  return result[2].results.length ? reply(200,result[2].results[0]) : fail(409,"請重新取得最新批次。");
}

async function readHistory(db, seed) {
  const [records,latest,success,change] = await db.batch([
    db.prepare("SELECT payload FROM case_history ORDER BY case_id"),
    db.prepare("SELECT * FROM collection_runs WHERE kind!='seed' ORDER BY checked_at DESC LIMIT 1"),
    db.prepare("SELECT * FROM collection_runs WHERE kind='rss' ORDER BY checked_at DESC LIMIT 1"),
    db.prepare("SELECT * FROM collection_runs WHERE added+updated>0 OR kind='seed' ORDER BY checked_at DESC LIMIT 1")
  ]);
  const version = change.results[0];
  const check = row => row && ({time:row.checked_at,success:row.kind==="rss",added:row.added,updated:row.updated});
  return {...seed,version:version?.run_id || "snapshot", cases:version ? records.results.map(r=>JSON.parse(r.payload)) : seed.cases,
    batch:version ? {label:"D1 案件歷史庫",captured_at:version.checked_at} : seed.batch,
    checks:{latest:check(latest.results[0]) || seed.checks.latest,last_success:check(success.results[0]) || seed.checks.last_success}};
}

async function exportCases(request, env, seed) {
  if (request.method !== "GET") return fail(405,"請使用 GET。");
  const bearer = /^Bearer (.+)$/.exec(request.headers.get("Authorization") || "");
  if (!await matchesPassword(bearer?.[1],env.CASE_READ_TOKEN)) return fail(403,"案件讀取驗證失敗。");
  const data = await readHistory(env.DB,seed);
  if (data.version === "snapshot") return fail(503,"線上案件庫尚未初始化。");
  return reply(200,{version:data.version,count:data.cases.length,cases:data.cases});
}
