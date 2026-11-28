import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {createHash, randomUUID} from "node:crypto";
import {handleAnalysis} from "../public_site/worker.mjs";

const cases = JSON.parse(readFileSync(new URL("../public_site/dist/published.json", import.meta.url))).cases;
const coop = cases.filter(r => r.institution.includes("合作金庫")).map(r => r.case_id);
const digest = code => createHash("sha256").update(code).digest("hex");
function fixture(t) {
  const sql = new DatabaseSync(":memory:");
  sql.exec(readFileSync(new URL("../public_site/drizzle/0000_visitor_analysis.sql",import.meta.url),"utf8"));
  t.after(() => sql.close());
  const env = {
    DB: {prepare(query) {
      return {bind(...params) {
        return {async first() {return sql.prepare(query).get(...params);},
          async run() {return {meta: sql.prepare(query).run(...params)};}};
      }};
    }},
    GEMINI_API_KEY: "mock", GEMINI_MODEL: "gemini-test", INVITE_HASHES: JSON.stringify(
      Object.fromEntries(["A","B","C"].map(slot => [slot,digest("sample-"+slot)])))
  };
  const success = () => Response.json({candidates:[{content:{parts:[{text:JSON.stringify({
    summary:"測試摘要",issues:"測試議題",limitations:"測試限制"})}]}}],modelVersion:"gemini-test-01"});
  const google = t.mock.method(globalThis, "fetch", async () => success());
  return {sql,env,google,success,async send(code="sample-A", ids=coop, requestId=randomUUID()) {
    const req=new Request("https://site.invalid/api/analysis",{method:"POST",
      headers:{"content-type":"application/json","Idempotency-Key":requestId},
      body:JSON.stringify({caseIds:ids,inviteCode:code})});
    const res=await handleAnalysis(req,env,cases);
    return {status:res.status,...await res.json()};
  }};
}
test("published cases and report, immutable replay, rejection and isolation",async t=>{
  const {send,google,env}=fixture(t);
  for (const args of [[""],["wrong"],["sample-A",[]],["sample-A",["unknown"]]]) assert.ok((await send(...args)).status>=400);
  assert.equal(google.mock.callCount(),0);
  const id=randomUUID();
  const ok=await send("sample-A",[...coop,coop[0]],id);
  assert.equal(ok.status,200);assert.equal(ok.remaining,2);assert.equal(ok.siteRemaining,8);
  assert.match(ok.report,/18,000,000 元/);assert.match(ok.report,/共 2 件/);assert.match(ok.report,/gemini-test-01/);
  assert.equal((ok.report.match(/https:\/\/www.fsc.gov.tw/g)||[]).length,2);
  assert.deepEqual(await send("sample-A",coop,id),ok);
  assert.equal((await send("sample-A",[coop[0]],id)).status,409);
  const other=await send("sample-B",[coop[0]],id);
  assert.equal(other.status,200);assert.match(other.report,/共 1 件/);
  assert.equal(google.mock.callCount(),2);
  env.INVITE_HASHES=JSON.stringify({B:digest("sample-B")});
  assert.equal((await send("sample-A",coop,id)).status,403);
});
test("atomic slot and site cap, rollover and replay across Taipei midnight",async t=>{
  const {send,google}=fixture(t);
  let now = Date.parse("2026-11-28T15:59:59Z");
  t.mock.method(Date,"now",()=>now);
  const id=randomUUID();
  const duplicate=await Promise.all([send("sample-A",coop,id),send("sample-A",coop,id)]);
  assert.ok(duplicate.some(r=>r.status===200));assert.equal(google.mock.callCount(),1);
  const rest=await Promise.all(Array.from({length:15},(_,i)=>send("sample-"+"ABC"[i%3])));
  assert.equal(rest.filter(r=>r.status===200).length,8);
  assert.equal(google.mock.callCount(),9);
  const denied=await send();assert.equal(denied.status,429);assert.equal(denied.siteRemaining,0);
  now+=2000;
  const replay=await send("sample-A",coop,id);assert.equal(replay.status,200);
  assert.equal(replay.remaining,3);assert.equal(replay.siteRemaining,9);assert.equal(google.mock.callCount(),9);
  assert.equal((await send()).remaining,2);
});
test("provider denial refunds exactly once, timeout holds slot without repeated generation",async t=>{
  const {send,google}=fixture(t);
  google.mock.mockImplementation(async()=>new Response("",{status:429}));
  const first=randomUUID();
  const refusal=await send("sample-A",coop,first);assert.equal(refusal.remaining,3);assert.equal(refusal.status,502);
  assert.deepEqual(await send("sample-A",coop,first),refusal);assert.equal(google.mock.callCount(),1);
  google.mock.mockImplementation(async()=>{throw new Error("sensitive details")});
  const next=randomUUID();const timed=await send("sample-A",coop,next);
  assert.equal(timed.remaining,2);assert.equal(timed.siteRemaining,8);
  assert.match(timed.error,/額度已保留/);assert.doesNotMatch(timed.error,/sensitive/);
  assert.deepEqual(await send("sample-A",coop,next),timed);assert.equal(google.mock.callCount(),2);
});
