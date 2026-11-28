import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {execFileSync} from "node:child_process";
execFileSync(process.execPath, ["public_site/build.mjs"]);
const {default: worker} = await import("../public_site/dist/server/index.js");

test("seed, changes, rolling feed, failures, replay and stale collection", async () => {
  const sql = new DatabaseSync(":memory:");
  for (const name of ["0002_member_reports","0003_case_history"]) {
    sql.exec(readFileSync("public_site/drizzle/" + name + ".sql","utf8"));
  }
  const env = {CASE_SYNC_TOKEN:"sync-test",CASE_READ_TOKEN:"read-test",DB:{
    prepare(q) {
      const stmt=sql.prepare(q);
      return {params:[],bind(...params){this.params=params;return this;},
        first(){return stmt.get(...this.params);},exec(){return {results:stmt.all(...this.params)};}};
    },
    batch(stmts){sql.exec("BEGIN");try {const r=stmts.map(s=>s.exec());sql.exec("COMMIT");return r;}
      catch(e){sql.exec("ROLLBACK");throw e;}}
  }};
  const rows = JSON.parse(readFileSync("public_site/dist/published.json")).cases;
  async function sync(kind,day,cases,id=kind+day,token="sync-test") {
    return worker.fetch(new Request("https://example.test/api/case-sync",{method:"POST",
      headers:{Authorization:"Bearer "+token},body:JSON.stringify({kind,rows:cases,id,time:new Date(Date.UTC(2026,0,day)).toISOString()})}),env);
  }
  assert.equal((await sync("seed",1,rows,"bad","wrong")).status,403);
  assert.equal((await sync("rss",1,rows)).status,409);
  assert.equal((await (await sync("seed",1,rows.slice(1))).json()).added,6);
  const exportUrl = "https://example.test/api/case-export";
  for (const authorization of ["","Bearer sync-test","read-test"]) {
    assert.equal((await worker.fetch(new Request(exportUrl,{headers:{Authorization:authorization}}),env)).status,403);
  }
  const exported = await (await worker.fetch(new Request(exportUrl,{headers:{Authorization:"Bearer read-test"}}),env)).json();
  assert.equal(exported.version,"seed1");
  assert.equal(exported.count,6);
  assert.deepEqual(exported.cases.map(row=>row.case_id).sort(), rows.slice(1).map(row=>row.case_id).sort());
  assert.equal((await sync("rss",2,rows,"read-only","read-test")).status,403);
  const changed={...rows[1],title:"修正公告"};
  const batch=[rows[0],changed];
  const first=await (await sync("rss",2,batch)).json();
  assert.equal(first.added,1);assert.equal(first.updated,1);
  assert.deepEqual(await (await sync("rss",2,batch)).json(),first);
  assert.equal((await (await sync("rss",3,batch)).json()).updated,0);
  assert.equal((await sync("rss",1,rows,"late")).status,409);
  assert.equal((await sync("failed",4,[])).status,200);
  sql.exec("CREATE TRIGGER deny_update BEFORE UPDATE ON case_history BEGIN SELECT RAISE(ABORT,'simulated failure'); END;");
  assert.equal((await sync("rss",5,rows)).status,503);
  assert.equal(sql.prepare("SELECT count(*) AS n FROM case_history").get().n,7);
  assert.equal(sql.prepare("SELECT count(*) AS n FROM collection_runs WHERE run_id='rss5'").get().n,0);
  assert.equal((await worker.fetch(new Request("https://example.test/api/collection-health"),env)).status,503);
  sql.close();
});
