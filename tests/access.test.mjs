import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {handleAccess} from "../public_site/access.mjs";
const origin="https://example.invalid";
test("匿名封鎖、舊報告回跳、直接分析、登出、輪替密碼與到期",async()=>{
 const sql=new DatabaseSync(":memory:");
 sql.exec(readFileSync(new URL("../public_site/drizzle/0001_access_sessions.sql",import.meta.url),"utf8"));
 const DB={prepare(q){return {bind(...args){const s=sql.prepare(q);return {first:()=>s.get(...args),run:()=>s.run(...args)};}};},
   batch(stmts){sql.exec("BEGIN");try{for(const s of stmts)s.run();sql.exec("COMMIT");}catch(e){sql.exec("ROLLBACK");throw e;}}};
 const env={DB,SITE_PASSWORD:"test-password"},files={"/index.html":"index","/reports/abc.html":"archive","/published.json":"data"};
 let calls=0;
 const send=(path,options={})=>handleAccess(new Request(origin+path,options),env,files,[],()=>{calls++;return new Response("ok");});
 const post=(obj,headers={})=>({method:"POST",headers:{Origin:origin,...headers},body:new URLSearchParams(obj)});
 async function login(password=env.SITE_PASSWORD){
  const page=await send("/login");const Cookie=page.headers.get("set-cookie").split(";")[0];
  return send("/login",post({password,return:"/reports/abc.html",csrf:Cookie.split("=")[1]},{Cookie}));
 }
 assert.equal((await send("/reports/abc.html")).status,303);
 assert.equal((await send("/published.json")).status,401);
 assert.equal((await send("/api/analysis",post({}))).status,401);
 assert.equal((await login("bad")).status,401);
 const res=await login();assert.equal(res.headers.get("location"),"/reports/abc.html");
 const headers={Cookie:res.headers.get("set-cookie").split(";")[0]};
 assert.equal(await (await send("/reports/abc.html",{headers})).text(),"archive");
 assert.equal((await send("/api/analysis",post({},headers))).status,200);assert.equal(calls,1);
 env.SITE_PASSWORD="replacement";assert.equal((await send("/api/session",{headers})).status,401);
 const logged={Cookie:(await login()).headers.get("set-cookie").split(";")[0]};
 await send("/api/logout",post({},logged));assert.equal((await send("/api/session",{headers:logged})).status,401);
 const exp={Cookie:(await login()).headers.get("set-cookie").split(";")[0]};
 sql.exec("UPDATE access_sessions SET expires_at=0");assert.equal((await send("/api/session",{headers:exp})).status,401);
 sql.close();
});
