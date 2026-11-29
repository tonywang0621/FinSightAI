// 將已發布的唯讀頁面及報告打包進 Worker，維持每個既有網址。
import { readFile, readdir, mkdir, writeFile } from "node:fs/promises";

const base = new URL("./dist/", import.meta.url);
const names = ["index.html", "app.js", "style.css", "published.json"];
for (const file of await readdir(new URL("reports/", base))) {
  if (/^[\w-]+\.(html|md)$/.test(file)) names.push("reports/" + file);
}
const assets = {};
for (const name of names) assets["/" + name] = await readFile(new URL(name, base), "utf8");

const source = await readFile(new URL("./worker.mjs", import.meta.url), "utf8");
const research = await readFile(new URL("./research.mjs", import.meta.url), "utf8");
const access = await readFile(new URL("./access.mjs", import.meta.url), "utf8");
const history = await readFile(new URL("./history.mjs", import.meta.url), "utf8");
const routes = `
const files = ${JSON.stringify(assets)};
const seed = JSON.parse(files["/published.json"]);
export default {async fetch(request, env) {
  try {
    const path = new URL(request.url).pathname;
    if (path === "/api/case-sync") return await handleSync(request,env);
    if (path === "/api/case-export") return await exportCases(request,env,seed);
    if (path === "/api/collection-health") {
      const row = await env.DB.prepare("SELECT checked_at FROM collection_runs WHERE kind='rss' ORDER BY checked_at DESC LIMIT 1").first();
      const fresh = row && Date.now()-Date.parse(row.checked_at) < 3*3600000;
      return reply(fresh ? 200 : 503,{fresh:!!fresh});
    }
    return await handleAccess(request,env,files,() => readHistory(env.DB,seed),handleAnalysis);
  }
  catch { return Response.json({error:"服務暫時無法完成請求，請稍後重試。"},{status:503,headers:{"Cache-Control":"private, no-store"}}); }
}};`;
await mkdir(new URL("server/", base), {recursive:true});
// Sites publishes one Worker module. Inline the same research implementation used by the tests.
const worker = source.replace(/^import\s*\{\s*runResearch\s*\}\s*from\s*["']\.\/research\.mjs["'];?\s*$/m, () => research.trimEnd());
await writeFile(new URL("server/index.js", base), [worker, access, history, routes].join("\n"));
