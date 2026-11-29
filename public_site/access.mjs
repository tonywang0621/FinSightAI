// 登入只在瀏覽器留下隨機記號；伺服器用當前密碼導出的摘要查詢工作階段。
const cookieName = "__Host-finsight-access";
const lifetime = 7 * 86400;
const encoder = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2,"0")).join("");
const privateHeaders = {"Cache-Control":"private, no-store", "Vary":"Cookie", "X-Content-Type-Options":"nosniff"};

function cookie(token, maxAge) {
  return cookieName + "=" + token + "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=" + maxAge;
}
async function sessionHash(token, password) {
  const key = await crypto.subtle.importKey("raw",encoder.encode(password),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  return hex(await crypto.subtle.sign("HMAC",key,encoder.encode(token)));
}
async function matchesPassword(candidate, password) {
  if (!password || typeof candidate !== "string" || !candidate || candidate.length > 256) return false;
  const [a,b]=await Promise.all([candidate,password].map(x=>crypto.subtle.digest("SHA-256",encoder.encode(x))));
  const x=new Uint8Array(a),y=new Uint8Array(b);
  let diff=0;
  for (let i=0;i<x.length;i++) diff |= x[i]^y[i];
  return diff===0;
}
function accessJson(body,status=200) {
  return Response.json(body,{status,headers:privateHeaders});
}
function safeDest(path) {
  return /^\/reports\/[a-z0-9-]+\.(html|md)$/.test(path) ? path : "/";
}
function redirectAccess(path, extra={}) {
  return new Response(null,{status:303,headers:{...privateHeaders,Location:path,...extra}});
}
export async function getAccess(request,env) {
  const token=(request.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(cookieName+"="))?.slice(cookieName.length+1);
  if (!/^[0-9a-f]{64}$/.test(token||"") || !env.SITE_PASSWORD) return null;
  const tokenHash=await sessionHash(token,env.SITE_PASSWORD);
  const record=await env.DB.prepare("SELECT token_hash FROM access_sessions WHERE token_hash=? AND expires_at>?").bind(tokenHash,Date.now()).first();
  return record ? {sessionId:record.token_hash} : null;
}
function accessForm(dest,message="",status=200) {
  const csrf=hex(crypto.getRandomValues(new Uint8Array(24)));
  return new Response(`<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>進入 FinSight AI</title>
<style>*{box-sizing:border-box}body{background:#eef3f1;font:17px/1.65 system-ui,sans-serif;color:#183d36;margin:0}main{max-width:440px;margin:12vh auto;background:white;border-top:4px solid #236e5e;padding:36px}h1{font-size:32px}input,button{width:100%;padding:12px;font:inherit;border:1px solid #788f88;border-radius:5px}button{margin-top:16px;background:#185d4e;color:white}label{display:block;margin-bottom:4px}p{color:#495e58}[role=alert]{color:#923323}@media(max-width:500px){main{margin:8vh 16px;padding:24px}}</style>
<main><strong>FinSight AI</strong><h1>進入銀行裁罰觀測站</h1><p>輸入通行密碼，即可查詢案件、閱讀報告與使用 Gemini 分析。</p>
<form method="post" action="/login"><input type="hidden" name="csrf" value="${csrf}"><input type="hidden" name="return" value="${safeDest(dest)}"><label for="password">通行密碼</label><input id="password" name="password" type="password" required maxlength="256" autocomplete="current-password"><button>進入網站</button></form>
${message ? '<p role="alert">'+message+'</p>' : ''}</main></html>`,{status,headers:{...privateHeaders,"Set-Cookie":"__Host-finsight-form="+csrf+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=900","Content-Type":"text/html; charset=utf-8","Referrer-Policy":"strict-origin-when-cross-origin","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'" }});
}
export async function handleAccess(request,env,assets,rows,analyze) {
  const url=new URL(request.url),path=url.pathname;
  const read=request.method==="GET"||request.method==="HEAD";
  if (!read && path!=="/login" && request.headers.get("Origin")!==url.origin) return accessJson({error:"請從本站送出請求。"},403);
  if (path==="/login" && request.method==="POST") {
    if (!env.SITE_PASSWORD || !env.DB) return accessForm("/","本站登入暫時無法使用。",503);
    const form=await request.formData(),dest=safeDest(form.get("return"));
    const csrf=form.get("csrf");
    const cookieToken=(request.headers.get("Cookie")||"").split(";").map(v=>v.trim()).find(v=>v.startsWith("__Host-finsight-form="));
    if (typeof csrf!=="string" || !/^[0-9a-f]{48}$/.test(csrf) || cookieToken!=="__Host-finsight-form="+csrf)
      return accessForm(dest,"登入表單已過期，請重新輸入密碼。",403);
    if (!await matchesPassword(form.get("password"),env.SITE_PASSWORD)) return accessForm(dest,"通行密碼不正確。",401);
    const token=hex(crypto.getRandomValues(new Uint8Array(32)));
    const now=Date.now();
    await env.DB.batch([env.DB.prepare("DELETE FROM access_sessions WHERE expires_at<=?").bind(now),
      env.DB.prepare("INSERT INTO access_sessions(token_hash,expires_at) VALUES(?,?)")
        .bind(await sessionHash(token,env.SITE_PASSWORD),now+lifetime*1000)]);
    return redirectAccess(dest,{"Set-Cookie":cookie(token,lifetime)});
  }
  const session=await getAccess(request,env);
  if (path==="/login" && read) {
    const dest=safeDest(url.searchParams.get("return"));
    return session ? redirectAccess(dest) : accessForm(dest);
  }
  if (path==="/api/logout" && request.method==="POST") {
    if(session) await env.DB.prepare("DELETE FROM access_sessions WHERE token_hash=?").bind(session.sessionId).run();
    const response=accessJson({ok:true});response.headers.append("Set-Cookie",cookie("",0));return response;
  }
  if (!session) {
    if (read && (path==="/" || path==="/index.html" || /^\/reports\/[a-z0-9-]+\.(html|md)$/.test(path))) return redirectAccess("/login?return="+encodeURIComponent(safeDest(path)));
    return accessJson({error:"請先輸入通行密碼。"},401);
  }
  if (path==="/api/session" && read) return accessJson({sessionId:session.sessionId});
  if (request.method === "DELETE" && path === "/api/reports") {
    const ids = await request.json().catch(() => null);
    if (!Array.isArray(ids) || !ids.length || !ids.every(id => typeof id === "string" && /^[0-9a-f-]{36}$/i.test(id)))
      return accessJson({error:"請重新載入報告清單。"},400);
    await env.DB.prepare(`UPDATE session_analysis SET status=410,result='這份報告已清除。',case_snapshot=NULL
      WHERE session_id=? AND status=200 AND request_id IN (SELECT value FROM json_each(?))`)
      .bind(session.sessionId,JSON.stringify(ids)).run();
    return accessJson({ok:true});
  }
  if (read && path === "/api/reports") {
    const db = env.DB.withSession ? env.DB.withSession("first-primary") : env.DB;
    const {results} = await db.prepare(`SELECT request_id,finished_ms,model,
      substr(result,1,1500) AS intro FROM session_analysis
      WHERE session_id=? AND status=200 ORDER BY finished_ms DESC,request_id DESC`).bind(session.sessionId).all();
    return accessJson(results.map(row => ({
      id:row.request_id, generated_at:new Date(row.finished_ms).toISOString(), model:row.model,
      scope:row.intro.match(/^本次範圍：(.+)$/m)?.[1] || "銀行裁罰分析"
    })));
  }
  const reportPath = read && path.match(/^\/api\/reports\/([0-9a-f-]{36})\.md$/i);
  if (reportPath) {
    const row = await env.DB.prepare("SELECT result FROM session_analysis WHERE session_id=? AND request_id=? AND status=200")
      .bind(session.sessionId,reportPath[1]).first();
    if (!row) return accessJson({error:"找不到這份報告。"},404);
    return new Response(request.method==="HEAD"?null:row.result,{headers:{...privateHeaders,"Content-Type":"text/plain; charset=utf-8"}});
  }
  if (typeof rows === "function" && (path === "/api/analysis" || path === "/api/research" || path === "/published.json" && read)) {
    const data = await rows();
    if (path === "/published.json") return accessJson(data);
    return analyze(request,env,data.cases,{...session,version:data.version});
  }
  if (path==="/api/analysis" || path==="/api/research") return analyze(request,env,rows,session);
  if (!read) return accessJson({error:"不支援此操作。"},405);
  const file=path==="/"?"/index.html":path;
  if (!Object.hasOwn(assets,file)) return new Response(null,{status:404,headers:privateHeaders});
  const types={html:"text/html",js:"text/javascript",css:"text/css",json:"application/json",md:"text/markdown"};
  return new Response(request.method==="HEAD"?null:assets[file],{headers:{...privateHeaders,"Content-Type":types[file.split(".").pop()]+"; charset=utf-8"}});
}
