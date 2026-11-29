"use strict";

const byId = (id) => document.getElementById(id);
const number = new Intl.NumberFormat("zh-TW");
const validAmount = (row) => row.fine_amount !== null && row.fine_amount !== undefined &&
  row.fine_amount !== "" && Number.isFinite(Number(row.fine_amount));
const money = (value) => number.format(value) + " 元";
let allCases = [];
let visibleCases = [];
let selectedIds = new Set();
let version;
let sending = false;
let sessionId = null;
let leaving = false;
const authChannel = typeof BroadcastChannel === "function" ? new BroadcastChannel("finsight.session") : null;
let privateMarkdown = "";
let displayedReportId = null;
const pendingRequests = new Map();
const retryPrefix = "finsight.analysis.pending.";

function elem(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function localTime(value) {
  if (!value) return "未記錄";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat("zh-TW", {
    timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).format(parsed) + "（台北時間）";
}

function totals(rows) {
  const known = rows.filter(validAmount);
  return {
    known: known.length,
    total: known.reduce((sum, row) => sum + Number(row.fine_amount), 0),
    institutions: new Set(rows.map((row) => row.institution).filter(Boolean)).size
  };
}

function coverage(cases) {
  const dates = cases.map((row) => row.penalty_date).filter(Boolean).sort();
  return dates.length ? dates[0] + " 至 " + dates[dates.length - 1] : "未提供裁處日期";
}

function describeChecks(checks) {
  const container = byId("checks");
  container.replaceChildren();
  if (checks.latest && !checks.latest.success) {
    container.append(elem("strong", "最近一次線上檢查失敗（" + localTime(checks.latest.time) + "）。"), " ");
  }
  const last = checks.last_success;
  if (last) {
    container.append("最近成功檢查金管會：" + localTime(last.time) +
      "，新增 " + last.added + " 件、更新 " + last.updated + " 件。");
  } else {
    container.append(checks.latest ? "尚無成功的線上檢查紀錄。" : "尚無線上檢查紀錄。");
  }
}

function showOverview(data) {
  const stats = totals(allCases);
  byId("period").textContent = coverage(allCases);
  byId("case-count").textContent = allCases.length + " 件";
  byId("bank-count").textContent = stats.institutions + " 家";
  byId("fine-total").textContent = stats.known ? money(stats.total) : "未提供";
  const batch = data.batch;
  let caption = "目前批次：" + batch.label;
  if (batch.captured_at) caption += " ｜ 網站資料更新：" + localTime(batch.captured_at);
  const changes = allCases.map((row) => row.updated_at).filter(Boolean).sort();
  if (changes.length) caption += " ｜ 最近案件異動：" + localTime(changes[changes.length - 1]);
  byId("batch").textContent = caption;
  describeChecks(data.checks);
}

function officialLink(url) {
  try {
    const link = new URL(url);
    if (link.protocol === "https:" && link.hostname === "www.fsc.gov.tw") {
      const anchor = elem("a", "公告 ↗", "official");
      anchor.href = link.href;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      anchor.setAttribute("aria-label", "開啟金管會官方公告（新分頁）");
      return anchor;
    }
  } catch { /* 沒有可追溯的官方連結。 */ }
  return elem("span", "未提供", "official");
}

function renderCase(row) {
  const article = elem("article", undefined, "case");
  const line = elem("div", undefined, "case-line");
  const time = elem("time", row.penalty_date || "日期未提供");
  if (row.penalty_date) time.dateTime = row.penalty_date;
  const info = elem("div", undefined, "case-info");
  const details = elem("details");
  const panel = elem("section");
  panel.append(elem("h3", row.title || "裁處原文"), elem("p", row.description || "未提供原文", "description"),
    elem("p", "案件編號 " + row.case_id + " ｜ 官方分類代碼 " + (row.official_category || "未提供"), "detail-meta"));
  details.append(elem("summary", (row.violation_type || "未分類") + " · 查看原文"), panel);
  const box = elem("input");
  box.type = "checkbox";
  box.checked = selectedIds.has(row.case_id);
  box.setAttribute("aria-label", "選取 " + row.institution + " 案件 " + row.case_id);
  box.addEventListener("change", () => {
    if (box.checked) selectedIds.add(row.case_id);
    else selectedIds.delete(row.case_id);
    updateAnalyzeButton();
  });
  info.append(box,elem("span", row.institution || "機構未提供", "bank"), details);
  line.append(time, info, elem("span", validAmount(row) ? money(row.fine_amount) : "金額未提供", "amount"),
    officialLink(row.source_url));
  article.append(line);
  return article;
}

function setResultsExpanded(expanded) {
  byId("case-results").hidden = !expanded;
  const toggle = byId("toggle-results");
  toggle.setAttribute("aria-expanded", String(expanded));
  toggle.textContent = expanded ? "收起搜尋結果" : "展開搜尋結果";
}

function updateCases() {
  const term = byId("institution").value.trim();
  const kind = byId("category").value;
  const from = byId("from").value;
  const until = byId("until").value;
  const invalidRange = from && until && from > until;
  byId("until").setAttribute("aria-invalid", String(Boolean(invalidRange)));
  visibleCases = allCases.filter((row) =>
    (!term || (row.institution || "").includes(term)) &&
    (!kind || row.violation_type === kind) &&
    (!from || (row.penalty_date && row.penalty_date >= from)) &&
    (!until || (row.penalty_date && row.penalty_date <= until))
  );
  selectedIds = new Set(visibleCases.map(row => row.case_id));
  const stats = totals(visibleCases);
  const value = stats.known ? money(stats.total) : "無已知金額";
  byId("result-summary").textContent = invalidRange ? "請將起始裁處日期設為結束日期以前或同一天。" :
    "符合 " + visibleCases.length + " 件 ｜ 已知罰鍰合計 " + value + "（金額已知 " + stats.known + " 件）";
  byId("case-list").replaceChildren(...(visibleCases.length
    ? visibleCases.map(renderCase)
    : [elem("p", "沒有符合條件的案件。", "empty")]));
  setResultsExpanded(true);
  byId("download").disabled = !visibleCases.length;
  updateAnalyzeButton();
}

function downloadCsv() {
  const fields = ["case_id", "institution", "penalty_date", "fine_amount", "violation_type",
    "title", "description", "source_url", "official_category"];
  const quote = (value) => {
    const text = String(value ?? "");
    const safeText = /^[=+@\-\t\r]/.test(text) ? "'" + text : text;
    return '"' + safeText.replaceAll('"', '""') + '"';
  };
  const lines = [fields.join(","), ...visibleCases.map((row) => fields.map((f) => quote(row[f])).join(","))];
  const link = document.createElement("a");
  const url = URL.createObjectURL(new Blob(["\uFEFF", lines.join("\r\n"), "\r\n"], {type: "text/csv;charset=utf-8"}));
  link.href = url;
  link.download = "penalties.csv";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function updateAnalyzeButton() {
  const button = byId("analyze");
  const all = byId("select-all");
  all.checked = !!visibleCases.length && selectedIds.size === visibleCases.length;
  all.indeterminate = selectedIds.size > 0 && !all.checked;
  all.disabled = !visibleCases.length;
  button.disabled = !sessionId || sending || !selectedIds.size;
  button.textContent = sending ? "分析執行中…" : `用 Gemini 分析選取的 ${selectedIds.size} 筆`;
}

function showPrivateReport(markdown, rows) {
  privateMarkdown = markdown;
  const names = [...new Set(rows.map(row => row.institution))];
  byId("trial-scope").textContent = `送出時的範圍：${names.join("、")} ｜ ${rows.length} 件 ｜ ${coverage(rows)}`;
  renderReport(byId("trial-body"), markdown, rows);
  byId("trial-output").hidden = false;
}

function renderReport(body, markdown, rows) {
  body.replaceChildren();
  const officialUrls = new Set(rows.map(row => row.source_url));
  for (const line of markdown.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const isHeading = /^#{1,6} /.test(line);
    const block = document.createElement(isHeading ? "h4" : "p");
    const content = line.replace(/^#{1,6} /, "").replace(/^[-*] /, "• ");
    const links = /\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g;
    let index = 0;
    for (const match of content.matchAll(links)) {
      block.append(content.slice(index, match.index));
      if (officialUrls.has(match[2])) {
        const a = officialLink(match[2]);
        a.textContent = match[1];
        block.append(a);
      } else {
        block.append(match[1]);
      }
      index = match.index + match[0].length;
    }
    block.append(content.slice(index));
    body.append(block);
  }
}

function downloadPrivateReport() {
  if (!privateMarkdown) return;
  const url = URL.createObjectURL(new Blob([privateMarkdown], {type: "text/markdown;charset=utf-8"}));
  const a = elem("a");
  a.href = url;
  a.download = "finsight-analysis.md";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function requestSlot(session, ids) {
  const raw = new TextEncoder().encode(JSON.stringify([session, version, ids]));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", raw));
  return retryPrefix + Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("");
}

function reserveRequestId(slot) {
  let id = pendingRequests.get(slot);
  try { id = id || sessionStorage.getItem(slot); } catch { /* 無瀏覽器儲存空間時仍可在本頁重送。 */ }
  if (!id) id = crypto.randomUUID();
  pendingRequests.set(slot, id);
  try { sessionStorage.setItem(slot, id); } catch { /* 頁面內仍保留請求識別碼。 */ }
  return id;
}

function finishRequest(slot) {
  pendingRequests.delete(slot);
  try { sessionStorage.removeItem(slot); } catch { /* 瀏覽器儲存空間不可用。 */ }
}

function reloadPage() {
  leaving = true;
  privateMarkdown = "";
  byId("trial-body").replaceChildren();
  byId("content").hidden = true;
  location.reload();
}

async function sessionFetch(path, options = {}) {
  const response = await fetch(path, {cache: "no-store", ...options});
  if (response.status === 401) {
    reloadPage();
    throw new Error("登入已過期");
  }
  return response;
}

async function logout() {
  const button = byId("logout");
  button.disabled = true;
  try {
    const response = await fetch("/api/logout", {method: "POST", cache: "no-store", headers: {"Content-Type": "application/json"}, body: "{}"});
    if (!response.ok && response.status !== 401) throw new Error();
    authChannel?.postMessage("logout");
    reloadPage();
  } catch {
    byId("loading").textContent = "無法登出，請再試一次。";
    byId("loading").hidden = false;
    button.disabled = false;
  }
}

async function generateReport(event) {
  event.preventDefault();
  if (!sessionId || sending || !selectedIds.size) return;
  const status = byId("analysis-status");
  const rows = visibleCases.filter(row => selectedIds.has(row.case_id));
  const ids = rows.map(row => row.case_id).sort();
  sending = true;
  updateAnalyzeButton();
  status.textContent = `正在分析送出時選取的 ${rows.length} 筆案件…`;
  try {
    const slot = await requestSlot(sessionId, ids);
    const reportId = reserveRequestId(slot);
    const response = await sessionFetch("/api/analysis", {
      method: "POST", cache: "no-store",
      headers: {"Content-Type": "application/json", "Idempotency-Key": reportId},
      body: JSON.stringify({caseIds: ids, version})
    });
    const result = await response.json();
    if (leaving) return;
    if (response.ok && typeof result.report === "string" && result.report.trim()) {
      displayedReportId = reportId;
      showPrivateReport(result.report, rows);
      finishRequest(slot);
      void refreshReports();
      status.textContent = "報告已完成，可於下方閱讀及下載。";
    } else if (typeof result.error === "string") {
      // 服務端返回終態後可發起新請求；處理中則重用原識別碼。
      const unresolved = response.status === 409 || response.status === 202 ||
        (response.status >= 500 && response.status !== 502);
      if (!unresolved || result.retryWithNewId) finishRequest(slot);
      status.textContent = result.error;
    } else {
      throw new Error("未確認請求結果");
    }
  } catch {
    status.textContent = "尚未收到可確認的結果。在此分頁以相同案件再次按下分析，可查詢原請求。";
  } finally {
    sending = false;
    updateAnalyzeButton();
  }
}

async function openReport(file, scope) {
  const dialog = byId("report-reader");
  const body = byId("reader-body");
  const controller = new AbortController();
  dialog.addEventListener("close", () => controller.abort(), {once: true});
  byId("reader-title").textContent = scope;
  body.textContent = "正在載入報告…";
  dialog.showModal();
  dialog.scrollTop = 0;
  try {
    const response = await sessionFetch(file, {signal: controller.signal});
    if (!response.ok) throw new Error();
    const markdown = await response.text();
    if (!controller.signal.aborted) renderReport(body, markdown, allCases);
  } catch {
    if (!controller.signal.aborted) body.textContent = "無法讀取這份報告。請關閉後重新整理報告清單。";
  }
}

async function submitResearch(event) {
  event.preventDefault();
  const question = byId("research-question").value.trim();
  if (!question) return;
  const button = byId("research-submit");
  if (button.disabled) return;
  const status = byId("research-status");
  button.disabled = true;
  status.textContent = "正在理解你的問題。若需要查案，稍後會開啟研究報告…";
  try {
    const slot = await requestSlot(sessionId, ["research", question]);
    const id = reserveRequestId(slot);
    const response = await sessionFetch("/api/research", {method:"POST",
      headers:{"Content-Type":"application/json","Idempotency-Key":id},body:JSON.stringify({version,question})});
    const result = await response.json();
    if (!response.ok) {
      if (result.retryWithNewId || (response.status !== 409 && response.status !== 503)) finishRequest(slot);
      status.textContent = result.error || "研究暫時無法完成。";
      return;
    }
    finishRequest(slot);
    if (result.guidance) {
      status.textContent = result.guidance;
      return;
    }
    status.textContent = "結果已加入本次登入的分析報告。";
    await refreshReports();
    if (!leaving && !byId("report-reader").open) {
      await openReport("/api/reports/"+id+".md", question);
    }
  } catch {
    status.textContent = "連線中斷。可再次送出同一問題查詢原研究結果。";
  } finally {
    button.disabled = false;
  }
}

function reportCard(report) {
  const item = elem("article", undefined, "report");
  const info = elem("div");
  info.append(elem("h3", report.scope), elem("p", localTime(report.generated_at) + " ｜ " + report.model));
  const actions = elem("div", undefined, "report-actions");
  const file = "/api/reports/" + encodeURIComponent(report.id) + ".md";
  const read = elem("button", "閱讀報告", "report-open");
  read.type = "button";
  read.addEventListener("click", () => openReport(file, report.scope));
  const download = elem("a", "下載 Markdown");
  download.href = file;
  download.download = report.id + ".md";
  const remove = elem("button", "×", "reset remove-report");
  remove.type = "button";
  remove.title = "刪除這份報告";
  remove.setAttribute("aria-label", "刪除報告：" + report.scope + "，" + localTime(report.generated_at));
  remove.addEventListener("click", () => clearReports([report.id], "刪除這份報告？"));
  actions.append(read, download, remove);
  item.append(info, actions);
  return item;
}

let reportListRequest = 0;
let listedIds = [];
let clearing = false;
async function clearReports(ids, question) {
  if (clearing || !ids.length || !window.confirm(question + "刪除後無法還原。")) return;
  clearing = true;
  const button = byId("clear-reports");
  button.disabled = true;
  const status = byId("clear-status");
  try {
    const response = await sessionFetch("/api/reports", {method:"DELETE",
      headers:{"Content-Type":"application/json"}, body:JSON.stringify(ids)});
    if (!response.ok) throw new Error();
    if (ids.includes(displayedReportId)) {
      displayedReportId = null;
      privateMarkdown = "";
      byId("trial-body").replaceChildren();
      byId("trial-output").hidden = true;
      byId("analysis-status").textContent = "";
    }
    status.textContent = "已刪除 " + ids.length + " 份報告。";
  } catch {
    status.textContent = "無法確認清除結果，請檢查清單後重試。";
  } finally {
    clearing = false;
    await refreshReports();
  }
}
async function refreshReports() {
  const request = ++reportListRequest;
  const list = byId("report-list");
  try {
    const response = await sessionFetch("/api/reports");
    if (!response.ok) throw new Error();
    const reports = await response.json();
    if (request !== reportListRequest || leaving) return;
    listedIds = reports.map(report => report.id);
    byId("clear-reports").disabled = clearing || !listedIds.length;
    list.replaceChildren(...(reports.length ? reports.map(reportCard) :
      [elem("p", "選取案件並完成 Gemini 分析後，報告會出現在這裡。", "empty")]));
  } catch {
    if (request === reportListRequest && !leaving) {
      listedIds = [];
      byId("clear-reports").disabled = true;
      list.textContent = "暫時無法載入報告清單，請重新整理。";
    }
  }
}

async function start() {
  try {
    const sessionResponse = await sessionFetch("/api/session");
    if (!sessionResponse.ok) throw new Error("無法取得登入狀態");
    const session = await sessionResponse.json();
    sessionId = session.sessionId;
    if (!sessionId) throw new Error("缺少登入資訊");
    const response = await sessionFetch("./published.json");
    if (!response.ok) throw new Error("讀取失敗");
    const data = await response.json();
    version = data.version;
    allCases = [...data.cases].sort((a, b) =>
      (b.penalty_date || "").localeCompare(a.penalty_date || "") || String(b.case_id).localeCompare(String(a.case_id)));
    showOverview(data);
    const categories = [...new Set(allCases.map((row) => row.violation_type).filter(Boolean))].sort();
    for (const kind of categories) byId("category").add(new Option(kind, kind));
    void refreshReports();
    byId("filters").addEventListener("input", updateCases);
    byId("filters").addEventListener("submit", (event) => event.preventDefault());
    byId("filters").addEventListener("reset", () => setTimeout(updateCases, 0));
    byId("select-all").addEventListener("change", event => {
      selectedIds = new Set(event.target.checked ? visibleCases.map(row => row.case_id) : []);
      for (const box of byId("case-list").querySelectorAll("input")) box.checked = event.target.checked;
      updateAnalyzeButton();
    });
    byId("toggle-results").addEventListener("click", () => setResultsExpanded(byId("case-results").hidden));
    byId("download").addEventListener("click", downloadCsv);
    byId("toggle-analysis").addEventListener("click", event => {
      const panel = byId("analysis-panel");
      panel.hidden = !panel.hidden;
      event.currentTarget.setAttribute("aria-expanded", String(!panel.hidden));
      event.currentTarget.textContent = panel.hidden ? "展開分析區" : "收起分析區";
    });
    byId("research-form").addEventListener("submit", submitResearch);
    byId("trial-form").addEventListener("submit", generateReport);
    byId("clear-reports").addEventListener("click", () =>
      clearReports([...listedIds], `全部清除本次登入清單中的 ${listedIds.length} 份報告？`));
    byId("download-private").addEventListener("click", downloadPrivateReport);
    updateCases();
    byId("loading").hidden = true;
    byId("content").hidden = false;
  } catch {
    byId("loading").textContent = "無法載入已發布資料，請重新整理頁面。";
  }
}
byId("logout").addEventListener("click", logout);
if (authChannel) authChannel.onmessage = (event) => {
  if (event.data === "logout") reloadPage();
};
window.addEventListener("pagehide", () => { byId("content").hidden = true; });
window.addEventListener("pageshow", (event) => { if (event.persisted) reloadPage(); });
start();
