"""依序匯入、分析、產生報告，成功後才替換最新報告。"""
import json
import os
from datetime import datetime, timedelta, timezone
from tempfile import NamedTemporaryFile
import re
from uuid import uuid4

import requests
from finsight.analysis import frame, metrics, money
from finsight import run_checks
from finsight.data_loader import ROOT, load_cases
from finsight.database import connection, save_cases, monthly_totals, read_cases

REPORT = ROOT / "reports" / "latest_report.md"
PORTAL = "https://data.gov.tw/dataset/10292"


def list_models():
    """列出此金鑰查得到且支援 generateContent 的 Gemini 模型。"""
    key = os.getenv("GEMINI_API_KEY")
    if not key:
        raise ValueError("請先設定 GEMINI_API_KEY。")
    names = set()
    params = {"pageSize": 1000}
    while True:
        response = requests.get("https://generativelanguage.googleapis.com/v1beta/models",
                                headers={"x-goog-api-key": key}, params=params, timeout=15)
        response.raise_for_status()
        page = response.json()
        for item in page.get("models", []):
            name = item.get("name", "")
            # 清單只是候選來源，報告所需的 JSON 格式由實際請求驗證。
            specialized = {"image", "tts", "audio", "live", "robotics", "embedding", "computer", "video"}
            if (name.startswith("models/gemini-") and not specialized.intersection(name.split("-"))
                    and "generateContent" in item.get("supportedGenerationMethods", [])):
                names.add(name.removeprefix("models/"))
        if not page.get("nextPageToken"):
            return sorted(names)
        params["pageToken"] = page["nextPageToken"]


def commentary(evidence, model=None):
    model = model or os.getenv("GEMINI_MODEL", "")
    key = os.getenv("GEMINI_API_KEY", "")
    if not key or not re.fullmatch(r"[\w.-]+", model):
        raise ValueError("請先在 .env 設定 GEMINI_API_KEY 和 GEMINI_MODEL，並重新啟動。")
    prompt = ("你是金融研究助理。依所附證據用繁體中文各寫一句摘要、趨勢、法遵議題與後續研究方向。"
              "勿自行計算、引用外部案件或法條、評級或提供法律意見。資料有限時指出限制。"
              "回傳 JSON 物件，鍵為 summary、trend、issues、next。證據如下。\n")
    res = requests.post(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
        headers={"x-goog-api-key": key}, json={"contents": [{"parts": [{"text": prompt + json.dumps(
            evidence, ensure_ascii=False, default=str)}]}], "generationConfig": {"responseMimeType": "application/json"}},
        timeout=60)
    if res.status_code in (400, 403, 404, 429, 503):
        hints = {400: "Google 拒絕這個請求，請確認金鑰或模型是否支援 JSON 輸出",
                 403: "此專案的存取權限受到限制", 404: "這個模型或端點目前無法使用",
                 429: "已達流量或配額限制，請查看專案配額或稍後重試",
                 503: "Google 服務暫時無法使用，可稍後重試"}
        raise ValueError(f"{model}（HTTP {res.status_code}）：{hints[res.status_code]}。")
    res.raise_for_status()
    try:
        parts = res.json()["candidates"][0]["content"]["parts"]
        result = json.loads("".join(part.get("text", "") for part in parts if not part.get("thought")))
        if all(isinstance(result[k], str) and result[k].strip() for k in ("summary", "trend", "issues", "next")):
            return result
    except (ValueError, TypeError, IndexError, KeyError):
        pass
    raise ValueError("模型沒有回傳完整的四項摘要，可重試。")


def run_agent(live, ai, status, model=None):
    status("讀取金管會 XML 與清理案件")
    try:
        rows = load_cases(live)
        with connection() as conn:
            counts = save_cases(conn, rows)
    except Exception:
        if live:
            run_checks.record(False)
        raise
    if live:
        run_checks.record(True, counts)
    status("MySQL 已提交：" + "、".join(f"{k} {v}" for k, v in counts.items()))
    with connection() as conn:
        historical = read_cases(conn)
        df = frame(historical)
        monthly = monthly_totals(conn)
    if df.empty:
        raise ValueError("尚無收錄案件可生成報告。")
    stats = metrics(df)
    examples = df.head(3)[["case_id", "title", "source_url"]].to_dict("records")
    groups = df.violation_type.value_counts().to_dict()
    dates = df.penalty_date.dropna()
    period = f"{dates.min():%Y-%m-%d} 至 {dates.max():%Y-%m-%d}" if len(dates) else "未提供"
    notes = dict(summary=f"收錄 {len(df)} 件銀行裁罰公告。", trend="", issues="依標題關鍵字分類。",
                 next="逐件核對原文的處分理由與改善措施，並追蹤後續公告。")
    if ai:
        model = model or os.getenv("GEMINI_MODEL", "")
        status("Gemini 正在根據統計與代表案件撰寫分析")
        notes = commentary(dict(metrics=stats, period=period, months=monthly, categories=groups, cases=examples), model=model)
    stamp = datetime.now(timezone(timedelta(hours=8))).isoformat(timespec="seconds")
    source = "線上 RSS" if live else "隨附快照"
    mode = "Gemini AI 分析" if ai else "統計報告（未呼叫 AI）"
    sections = [
        ("Executive Summary", f"裁處期間 {period}。{notes['summary']}"),
        ("Key Metrics", "\n".join(f"- {k}：{v}" for k, v in stats.items())),
        ("Trend Analysis", notes["trend"] + "\n\n" + "\n".join(
            f"- {r['month']}：{r['cases']} 件，已知罰鍰 {money(r['total'])}（金額已知 {r['known']} 件）" for r in monthly)),
        ("Key Compliance Issues", notes["issues"] + "\n\n" + "\n".join(f"- {k}：{v} 件" for k,v in groups.items())),
        ("Representative Cases", "最近三件收錄裁處\n\n" + "\n".join(f"- [{r['title']}]({r['source_url']})" for r in examples)),
        ("Suggested Next Actions", notes["next"]),
        ("Data Limitations", f"資料來自已匯入的重大裁罰公告，僅收錄可辨識銀行的案件。缺金額 {len(df)-stats['金額已知']} 件，缺日期 {len(df)-len(dates)} 件。平均僅含金額已知案件。分類由系統推估，收錄件數無法代表銀行整體風險。"),
        ("References", f"- [金管會重大裁罰案件資料集]({PORTAL})\n- 代表案件連結見第五節。")]
    report = f"# 銀行裁罰分析\n\n{mode} ｜ {stamp} ｜ 本次匯入：{source}\n\n" + "\n\n".join(
        f"## {i}. {heading}\n\n{body.strip()}" for i, (heading, body) in enumerate(sections, 1))
    REPORT.parent.mkdir(exist_ok=True)
    # 封存同一次查詢的案件與報告，管理者審閱後才發布。
    drafts = REPORT.parent / "drafts"
    drafts.mkdir(exist_ok=True)
    draft_path = drafts / f"{uuid4().hex}.json"
    bundle = dict(report=report + "\n", generated_at=stamp, source=source, period=period,
                  count=len(df), model=model if ai else None, mode=mode, cases=historical,
                  batch={"label": "已發布歷史案件 · " + stamp, "captured_at": None})
    with NamedTemporaryFile("w", dir=drafts, delete=False, encoding="utf-8") as tmp:
        json.dump(bundle, tmp, ensure_ascii=False, default=str)
    os.replace(tmp.name, draft_path)
    status(f"可審閱草稿：reports/drafts/{draft_path.name}")
    with NamedTemporaryFile("w", dir=REPORT.parent, delete=False, encoding="utf-8") as tmp:
        tmp.write(report + "\n")
    os.replace(tmp.name, REPORT)
    return counts
