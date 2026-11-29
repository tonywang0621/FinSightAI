import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {randomUUID} from "node:crypto";
import {handleAnalysis} from "../public_site/worker.mjs";

const cases = JSON.parse(readFileSync(new URL("../public_site/dist/published.json", import.meta.url))).cases;
const coop = cases.filter(r => r.institution.includes("合作金庫")).map(r => r.case_id);
const alice = {sessionId: "session-A"};
const bob = {sessionId: "session-B"};

function setup(t) {
  const sql = new DatabaseSync(":memory:");
  sql.exec(readFileSync(new URL("../public_site/drizzle/0002_member_reports.sql", import.meta.url), "utf8"));
  sql.exec(readFileSync(new URL("../public_site/drizzle/0003_case_history.sql", import.meta.url), "utf8"));
  t.after(() => sql.close());
  const env = {
    DB: {prepare(query) {
      return {bind(...params) {
        return {
          async first() {return sql.prepare(query).get(...params);},
          async run() {return {meta: sql.prepare(query).run(...params)};}
        };
      }};
    }},
    GEMINI_API_KEY: "test-api-key",
    GEMINI_MODEL: "gemini-test"
  };
  const google = t.mock.method(globalThis, "fetch", async () => Response.json({
    candidates: [{content: {parts: [{text: JSON.stringify({summary:"摘要",issues:"議題",limitations:"限制"})}]}}],
    modelVersion: "gemini-test-01", usageMetadata: {totalTokenCount: 42}
  }));
  async function send(session=alice, ids=coop, id=randomUUID(), extra={},path="/api/analysis") {
    const request = new Request("https://example.test"+path, {method: "POST",
      headers: {"content-type":"application/json","Idempotency-Key":id},
      body: JSON.stringify({caseIds:ids, ...extra})});
    const response = await handleAnalysis(request,env,cases,session);
    assert.equal(response.headers.get("cache-control"), "no-store");
    return {status: response.status, ...await response.json()};
  }
  return {google,sql,send};
}

test("session required; client-supplied session ID, password and old invite cannot authorize analysis", async t => {
  const {send,google} = setup(t);
  const forged = {sessionId: alice.sessionId, inviteCode:"sample-A", password:"test-password"};
  assert.equal((await send(null,coop,randomUUID(),forged)).status,401);
  assert.equal((await send({},coop,randomUUID(),forged)).status,401);
  assert.equal((await send(alice,[])).status,400);
  assert.equal((await send(alice,["unknown"])).status,400);
  assert.equal(google.mock.callCount(),0);
});

test("scope, real provider model and usage are saved, replay and isolation by session", async t => {
  const {send,google,sql} = setup(t);
  const id = randomUUID();
  const out = await send(alice,[...coop,coop[0]],id);
  assert.equal(out.status,200);
  assert.match(out.report,/18,000,000 元/);
  assert.match(out.report,/共 2 件/);
  assert.match(out.report,/gemini-test-01/);
  assert.equal((out.report.match(/https:\/\/www.fsc.gov.tw/g)||[]).length,2);
  assert.deepEqual(await send(alice,coop,id),out);
  assert.equal((await send(alice,[coop[0]],id)).status,409);
  assert.equal((await send(null,coop,id)).status,401);
  const other = await send(bob,[coop[0]],id);
  assert.match(other.report,/共 1 件/);
  assert.notEqual(other.report,out.report);
  assert.equal(google.mock.callCount(),2);
  const saved = sql.prepare("SELECT * FROM session_analysis WHERE session_id=?").get(alice.sessionId);
  assert.equal(saved.total_tokens,42);
  assert.equal(saved.model,"gemini-test-01");
  assert.ok(saved.finished_ms>=saved.started_ms);
});

test("concurrent request is processed once; fourth and tenth new requests succeed", async t => {
  const {send,google} = setup(t);
  const id=randomUUID();
  const duplicate=await Promise.all([send(alice,coop,id),send(alice,coop,id)]);
  assert.ok(duplicate.some(result=>result.status===200));
  assert.equal(google.mock.callCount(),1);
  for (let i=2;i<=12;i++) {
    assert.equal((await send()).status,200);
  }
  assert.equal(google.mock.callCount(),12);
});

test("provider quota and timeout are distinct, failures persisted and safe to replay",async t => {
  const {send,google,sql} = setup(t);
  google.mock.mockImplementation(async()=>new Response("private provider info",{status:429}));
  const first=randomUUID();
  const refusal=await send(alice,coop,first);
  assert.equal(refusal.status,502);
  assert.match(refusal.error,/Gemini 專案已達配額/);
  assert.deepEqual(await send(alice,coop,first),refusal);
  google.mock.mockImplementation(async()=>{throw new DOMException("sensitive details","TimeoutError");});
  const next=randomUUID();
  const timeout=await send(alice,coop,next);
  assert.match(timeout.error,/逾時/);
  assert.doesNotMatch(timeout.error,/sensitive/);
  assert.deepEqual(await send(alice,coop,next),timeout);
  assert.equal(google.mock.callCount(),2);
  assert.equal(sql.prepare("SELECT COUNT(*) AS total FROM session_analysis WHERE status=502").get().total,2);
});

test("自主研究只接受工作階段與問題，使用當下版本並保存同一請求的結果",async t=>{
  const {send,google,sql}=setup(t);
  const route="/api/research";
  const id=randomUUID();
  const question={question:"你好，沒有收錄的銀行有裁罰嗎？",version:"v2"};
  const session={...alice,version:"v2"};
  assert.equal((await send(null,[],id,question,route)).status,401);
  assert.equal((await send(session,[],id,{question:" "},route)).status,400);
  for (const greeting of ["你好", "您好！", "Hello 👋"]) {
    const result=await send(session,[],id,{question:greeting,version:"v2"},route);
    assert.match(result.guidance,/裁罰問題/);
    assert.equal(result.report,undefined);
  }
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM session_analysis").get().n,0);
  assert.equal((await send(session,[],id,{...question,version:"old"},route)).status,409);
  assert.equal(google.mock.callCount(),0);
  google.mock.mockImplementation(async (_url,req)=>{
    const body=JSON.parse(req.body);
    if (!body.tools) return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({action:"research",reply:"",focus:"沒有收錄的銀行"})}]}}]});
    const messages=body.contents;
    const parts=messages.length===1 ? [{functionCall:{name:"search_cases",args:{institution:"無此銀行"}}}]
      : [{text:JSON.stringify({findings:[{text:"本庫無此銀行的案件。",sources:[]}],limitations:"限已發布資料。"})}];
    return Response.json({candidates:[{content:{role:"model",parts}}],usageMetadata:{totalTokenCount:10}});
  });
  const res=await send(session,[],id,question,route);
  assert.equal(res.status,200);
  assert.match(res.report,/符合 0 件/);
  assert.deepEqual(await send(session,[],id,question,route),res);
  assert.equal((await send(session,[],id,{...question,question:"不同的問題"},route)).status,409);
  assert.equal(google.mock.callCount(),3);
  assert.equal(sql.prepare("SELECT total_tokens FROM session_analysis WHERE session_id=?").get(alice.sessionId).total_tokens,20);
});

test("閒聊與需要釐清的提問只回覆，重送不重複呼叫或讀取案件", async t=>{
  const {send,google,sql}=setup(t);
  google.mock.mockImplementation(async(_url,req)=>{
    const body=JSON.parse(req.body);
    assert.equal(body.tools,undefined);
    return Response.json({candidates:[{content:{parts:[{text:JSON.stringify({action:"reply",reply:"你想查這家銀行哪方面的裁罰？"})}]}}]});
  });
  const id=randomUUID(), args=[alice,[],id,{question:"那合作金庫呢？"},"/api/research"];
  const answer=await send(...args);
  assert.match(answer.guidance,/哪方面/);
  assert.deepEqual(await send(...args),answer);
  assert.equal(google.mock.callCount(),1);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM session_analysis WHERE status=200").get().n,0);
});

test("研究分流不得自行補銀行，也不能把單純查詢意願當作範圍",async t=>{
  const {send,google,sql}=setup(t);
  for (const focus of ["查詢裁罰","合作金庫","我今天心情好 想查詢裁罰",""]) {
    google.mock.mockImplementation(async()=>Response.json({candidates:[{content:{parts:[{
      text:JSON.stringify({action:"research",reply:"",focus})
    }]}}]}));
    const result=await send(alice,[],randomUUID(),{question:"我今天心情好 想查詢裁罰"},"/api/research");
    assert.match(result.guidance,/你想查哪方面/);
  }
  assert.equal(google.mock.callCount(),4);
  assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM session_analysis WHERE status=200").get().n,0);
});
