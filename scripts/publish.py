"""管理者發布已核對的案件與報告。公開目錄只需靜態檔案即可提供服務。"""
import argparse
from contextlib import closing
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from hashlib import sha256
from html import escape
import json
import os
from pathlib import Path
import re
import sqlite3
from tempfile import NamedTemporaryFile, gettempdir
from urllib.parse import urlsplit

from finsight.data_loader import FIELDS, ROOT, load_cases

DIST = ROOT / "public_site" / "dist"
META = ("generated_at", "source", "period", "count", "model", "mode")
EMPTY_CHECKS = {"latest": None, "last_success": None}


def encode(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True, indent=2) + "\n"


def instant(value):
    stamp = datetime.fromisoformat(value)
    if stamp.tzinfo is None:
        raise ValueError("發布與檢查時間必須包含時區")
    return stamp


def public_rows(rows):
    """只發布指定的案件欄位，日期轉為 ISO，金額保留數值型別。"""
    seen = set()
    result = []
    for row in rows:
        item = {field: row[field] for field in FIELDS}
        if item["case_id"] in seen:
            raise ValueError("案件編號重複")
        seen.add(item["case_id"])
        link = urlsplit(item["source_url"])
        if link.scheme != "https" or link.hostname != "www.fsc.gov.tw":
            raise ValueError("缺少官方 HTTPS 案件連結")
        if item["fine_amount"] is not None:
            value = Decimal(str(item["fine_amount"]))
            if not value.is_finite() or value < 0 or value != value.to_integral_value():
                raise ValueError("罰鍰金額須為非負整數元或空值")
            item["fine_amount"] = int(value)
        if item["penalty_date"]:
            item["penalty_date"] = date.fromisoformat(str(item["penalty_date"])[:10]).isoformat()
        if row.get("updated_at"):
            changed = datetime.fromisoformat(str(row["updated_at"]))
            if changed.tzinfo is None:
                # MySQL 連線使用 +08:00，資料庫驅動回傳無時區的 datetime。
                changed = changed.replace(tzinfo=timezone(timedelta(hours=8)))
            item["updated_at"] = changed.isoformat()
        result.append(item)
    return sorted(result, key=lambda r: (r["penalty_date"] or "", r["case_id"]), reverse=True)


def report_html(meta, report):
    """轉換本專案使用的 Markdown 標題、段落、清單與官方連結。"""
    def link(match):
        label, url = match.groups()
        parts = urlsplit(url)
        if parts.scheme == "https" and parts.hostname in {"www.fsc.gov.tw", "data.gov.tw"}:
            return f'<a href="{url}">{label}</a>'
        return label

    body = []
    in_list = False
    for line in report.splitlines():
        line = line.strip()
        bullet = line.startswith("- ")
        if in_list and not bullet:
            body.append("</ul>")
        if bullet and not in_list:
            body.append("<ul>")
        in_list = bullet
        if not line:
            continue
        if line.startswith("# "):
            continue  # 頁首提供相同的標題。
        tag = "p"
        if bullet:
            tag, line = "li", line[2:]
        elif line.startswith("## "):
            tag, line = "h2", line[3:]
        content = re.sub(r"\[([^\]]+)\]\(([^\s)]+)\)", link, escape(line))
        body.append(f"<{tag}>{content}</{tag}>")
    if in_list:
        body.append("</ul>")
    details = [("生成時間", meta["generated_at"]), ("本次來源", meta["source"]),
               ("資料期間", meta["period"]), ("收錄案件", f'{meta["count"]} 件'),
               ("報告類型", meta["mode"])]
    if meta["model"]:
        details.append(("模型", meta["model"]))
    metadata = "".join(f"<div><dt>{k}</dt><dd>{escape(str(v))}</dd></div>" for k, v in details)
    return f'''<!doctype html>
<html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>銀行裁罰分析 · {escape(meta["generated_at"][:10])} · FinSight AI</title>
<style>
*{{box-sizing:border-box}}body{{margin:0;background:#f7f8f5;color:#172e30;font:16px/1.8 system-ui,sans-serif}}
main{{max-width:840px;margin:auto;padding:32px clamp(18px,5vw,54px) 60px}}nav{{display:flex;justify-content:space-between;gap:14px;flex-wrap:wrap}}
h1,h2{{line-height:1.4}}h1{{font-size:clamp(32px,6vw,52px);margin:.8em 0 .4em}}
h2{{margin-top:2em;padding-top:.7em;border-top:1px solid #c6d1c9;font-size:1.35rem}}
dl{{padding:16px 20px;border-left:3px solid #167165;background:#e8f0ea}}dl div{{display:flex;gap:12px;flex-wrap:wrap}}dt{{color:#34564f}}dd{{margin:0}}a{{color:#006458;text-underline-offset:3px}}a:focus-visible{{outline:3px solid #b57518}}article{{overflow-wrap:anywhere}}
</style><main><nav><a href="../index.html">← 返回案件查詢</a><a href="./{meta["id"]}.md" download>下載 Markdown</a></nav>
<h1>銀行裁罰分析</h1><dl>{metadata}</dl><article>{"".join(body)}</article></main></html>
'''


def replace_text(path, text):
    """先寫同一目錄的暫存檔，讀者只會讀到完整版本。"""
    with NamedTemporaryFile("w", dir=path.parent, delete=False, encoding="utf-8", newline="\n") as tmp:
        name = tmp.name
        try:
            tmp.write(text)
        except BaseException:
            tmp.close()
            Path(name).unlink(missing_ok=True)
            raise
    try:
        os.replace(name, path)
    finally:
        Path(name).unlink(missing_ok=True)


def publish_report(dist, state, draft, batch):
    instant(draft["generated_at"])
    rows = public_rows(draft["cases"])
    if len(rows) != draft["count"]:
        raise ValueError("收錄件數與草稿案件數不一致")
    meta = {key: draft[key] for key in META}
    if "Gemini" in meta["mode"] and not meta["model"]:
        raise ValueError("Gemini 報告缺少模型名稱")
    report = draft["report"]
    if not isinstance(report, str) or not report.strip():
        raise ValueError("報告內容為空")
    digest = sha256(encode([meta, rows, report, batch]).encode()).hexdigest()[:24]
    meta["id"] = f'{meta["generated_at"][:10]}-{digest}'
    reports = dist / "reports"
    reports.mkdir(exist_ok=True)
    markdown = reports / (meta["id"] + ".md")
    html = markdown.with_suffix(".html")
    if not markdown.exists():
        replace_text(markdown, report)
    elif markdown.read_text(encoding="utf-8") != report:
        raise ValueError("既有版本內容不符，請檢查發布目錄")
    if not html.exists():
        replace_text(html, report_html(meta, report))
    catalog = {r["id"]: r for r in state.get("reports", [])}
    catalog[meta["id"]] = meta
    state["reports"] = sorted(catalog.values(), key=lambda r: (instant(r["generated_at"]), r["id"]), reverse=True)
    if state["reports"][0]["id"] == meta["id"]:
        state.update(cases=rows, batch=batch)


def bootstrap(dist, state):
    """舊版報告未保存模型 ID，保留原始記錄的限制。"""
    rows = public_rows(load_cases())
    dates = [r["penalty_date"] for r in rows if r["penalty_date"]]
    batch = {"label": "官方資料快照", "captured_at": "2026-11-28"}
    for filename, model in (("sample-report.md", None), ("gemini-report.md", "舊版報告未記錄模型")):
        raw = (ROOT / "docs" / filename).read_text(encoding="utf-8")
        heading = next(line for line in raw.splitlines() if " ｜ " in line)
        mode, stamp, origin = heading.split(" ｜ ", 2)
        draft = dict(report=raw, generated_at=stamp, mode=mode, model=model, count=len(rows),
                     period=f"{min(dates)} 至 {max(dates)}", source=origin.removeprefix("本次匯入："), cases=rows)
        publish_report(dist, state, draft, batch)


def publish(action, path=None, *, dist=DIST, checks=None):
    # 用 OS 釋放的 SQLite 排他交易協調同一主機上的並行發布。鎖檔位於公開目錄外。
    dist.mkdir(parents=True, exist_ok=True)
    identity = sha256(os.path.normcase(str(dist.resolve())).encode()).hexdigest()
    lock = Path(gettempdir()) / f"finsight-publish-{identity}.sqlite3"
    with closing(sqlite3.connect(lock, timeout=30)) as conn:
        conn.execute("BEGIN IMMEDIATE")
        manifest = dist / "published.json"
        state = json.loads(manifest.read_text(encoding="utf-8")) if manifest.exists() else {}
        if action == "bootstrap":
            bootstrap(dist, state)
        elif action == "draft":
            draft = json.loads(Path(path).read_text(encoding="utf-8"))
            batch = draft.get("batch") or {"label": f'已發布案件 · {draft["generated_at"]}',
                                           "captured_at": draft.get("captured_at")}
            publish_report(dist, state, draft, batch)
        elif action != "status" or not state.get("reports"):
            raise ValueError("請先發布快照或已核對的草稿")
        status = state.setdefault("checks", dict(EMPTY_CHECKS))
        for field in EMPTY_CHECKS:
            event = (checks or {}).get(field)
            previous = status.get(field)
            if event and (not previous or instant(event["time"]) >= instant(previous["time"])):
                status[field] = {k: event[k] for k in ("time", "success", "added", "updated")}
        replace_text(manifest, encode(state))
        conn.commit()
        return state


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="action", required=True)
    commands.add_parser("bootstrap", help="發布隨附官方快照和兩份已保存報告")
    commands.add_parser("draft", help="發布已核對的 Agent 草稿").add_argument("path", type=Path)
    commands.add_parser("status", help="只更新 RSS 檢查狀態")
    args = parser.parse_args()
    from finsight.run_checks import summary
    state = publish(args.action, getattr(args, "path", None), checks=summary())
    print(f'發布資料已備妥：{len(state["cases"])} 件，{len(state["reports"])} 份報告。')


if __name__ == "__main__":
    main()
