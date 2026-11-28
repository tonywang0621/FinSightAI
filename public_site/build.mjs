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
const access = await readFile(new URL("./access.mjs", import.meta.url), "utf8");
const routes = `
const files = ${JSON.stringify(assets)};
const caseRows = JSON.parse(files["/published.json"]).cases;
export default {async fetch(request, env) {
  try { return await handleAccess(request,env,files,caseRows,handleAnalysis); }
  catch { return Response.json({error:"服務暫時無法完成請求，請稍後重試。"},{status:503,headers:{"Cache-Control":"private, no-store"}}); }
}};`;
await mkdir(new URL("server/", base), {recursive:true});
await writeFile(new URL("server/index.js", base), source + "\n" + access + "\n" + routes);
