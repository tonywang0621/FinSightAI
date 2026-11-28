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
const routes = `
const publicFiles = ${JSON.stringify(assets)};
const publishedCases = JSON.parse(publicFiles["/published.json"]).cases;
const contentTypes = {html:"text/html",js:"text/javascript",css:"text/css",json:"application/json",md:"text/markdown"};
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (path === "/api/analysis") {
      try {
        return await handleAnalysis(request, env, publishedCases);
      } catch {
        return Response.json({error:"服務暫時無法完成要求。請稍後以相同請求重試。"},
          {status:503, headers:{"Cache-Control":"no-store"}});
      }
    }
    if (request.method !== "GET" && request.method !== "HEAD") return new Response(null,{status:405});
    const file = path === "/" ? "/index.html" : path;
    if (!Object.hasOwn(publicFiles,file)) return new Response(null,{status:404});
    return new Response(request.method === "HEAD" ? null : publicFiles[file], {
      headers:{"Content-Type":contentTypes[file.split(".").pop()] + "; charset=utf-8",
               "X-Content-Type-Options":"nosniff","Cache-Control":"no-cache"}
    });
  }
};
`;
await mkdir(new URL("server/", base), {recursive:true});
await writeFile(new URL("server/index.js", base), source + "\n" + routes);
