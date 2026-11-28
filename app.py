"""FinSight AI 的 Streamlit 入口。側欄切換三個操作頁。"""
import os
import xml.etree.ElementTree as ET

import mysql.connector
import plotly.express as px
import requests
import streamlit as st

from finsight.agent import REPORT, commentary, list_models, run_agent
from finsight.analysis import aggregate, frame, metrics
from finsight.data_loader import load_cases
from finsight.database import connection, read_cases

st.set_page_config(page_title="FinSight AI｜銀行裁罰分析", layout="wide")
st.sidebar.title("FinSight AI")
page = st.sidebar.radio("工作區", ["Dashboard", "Data Explorer", "AI Analysis Agent"])
errors = (mysql.connector.Error, requests.RequestException, OSError, ValueError, ET.ParseError)


def dashboard(df):
    stats = metrics(df)
    cards = st.columns(4)
    for card, label in zip(cards, ("收錄案件", "已知罰鍰總額", "平均罰鍰", "涉及機構")):
        card.metric(label, stats[label])
    st.caption(f"金額已知 {stats['金額已知']} / {len(df)} 件。金額單位為新臺幣，平均值僅含金額已知案件。")
    if df.empty:
        st.info("此條件沒有案件。")
        return
    monthly = aggregate(df.assign(月份=df.penalty_date.dt.strftime("%Y-%m")), "月份")
    banks = aggregate(df, "institution").rename(columns={"institution": "金融機構"})
    kinds = aggregate(df, "violation_type").rename(columns={"violation_type": "系統分類"})
    left, right = st.columns(2)
    left.plotly_chart(px.line(monthly, x="月份", y="案件數", markers=True, title="每月收錄案件"))
    right.plotly_chart(px.bar(kinds, x="案件數", y="系統分類", orientation="h", title="違規類型分布"))
    left.plotly_chart(px.bar(banks, x="金融機構", y="罰鍰金額", title="各機構已知罰鍰（元）"))
    right.plotly_chart(px.bar(banks, x="金融機構", y="案件數", title="各機構收錄案件"))
    with st.expander("每月案件數與已知罰鍰"):
        st.dataframe(monthly, hide_index=True)
    st.subheader("最近新增案件" if "created_at" in df else "最近裁處案件")
    order = "created_at" if "created_at" in df else "penalty_date"
    st.dataframe(df.sort_values([order, "case_id"], ascending=False).head(5)[["penalty_date", "institution", "title"]]
                 .rename(columns=LABELS), hide_index=True)


LABELS = {"institution": "金融機構", "penalty_date": "裁處日期", "fine_amount": "罰鍰（元）",
          "violation_type": "系統分類", "title": "案件標題"}


def explorer(df):
    term = st.text_input("搜尋機構名稱")
    df = df[df.institution.str.contains(term.strip(), regex=False)]
    order = st.selectbox("排序", ["裁處日期由新到舊", "罰鍰由高到低", "罰鍰由低到高"])
    field = "penalty_date" if order.startswith("裁處") else "fine_amount"
    df = df.sort_values(field, ascending=order.endswith("由低到高"))
    st.dataframe(df[list(LABELS)].rename(columns=LABELS), hide_index=True)
    st.download_button("下載篩選結果 CSV", df.to_csv(index=False).encode("utf-8-sig"), "penalties.csv", "text/csv")
    if not df.empty:
        indexed = df.set_index("case_id")
        case = st.selectbox("檢視案件原文", indexed.index, format_func=lambda i: f"{i} · {indexed.loc[i, 'institution']}")
        row = indexed.loc[case]
        st.link_button("開啟金管會裁處公告", row.source_url)
        st.caption(f"官方分類代碼 {row.official_category} ｜ 系統關鍵字分類 {row.violation_type}")
        st.text(row.description)


def filters(df):
    banks = st.sidebar.multiselect("金融機構", sorted(df.institution.unique()))
    kinds = st.sidebar.multiselect("違規類型（系統分類）", sorted(df.violation_type.unique()))
    dates = df.penalty_date.dropna()
    if len(dates) and st.sidebar.checkbox("限制裁處日期"):
        start, end = dates.min().date(), dates.max().date()
        bounds = st.sidebar.date_input("日期區間", (start, end), min_value=start, max_value=end)
        if len(bounds) == 2:
            df = df[df.penalty_date.dt.date.between(*bounds)]
    if banks:
        df = df[df.institution.isin(banks)]
    if kinds:
        df = df[df.violation_type.isin(kinds)]
    return df


st.title({"Dashboard": "銀行裁罰總覽", "Data Explorer": "歷史案件查詢",
          "AI Analysis Agent": "自動分析報告"}[page])
if page == "AI Analysis Agent":
    source = st.radio("本次匯入來源", ["金管會線上 RSS", "隨附官方快照"], horizontal=True)
    ai = st.checkbox("使用 Gemini 撰寫分析", value=bool(os.getenv("GEMINI_API_KEY")))
    model = os.getenv("GEMINI_MODEL", "")
    if ai:
        verified = st.session_state.setdefault("verified_report_models", [])
        with st.expander("測試其他模型"):
            if st.button("查詢候選模型"):
                try:
                    st.session_state["report_candidates"] = list_models()
                except errors as exc:
                    st.error(f"模型清單讀取失敗。{exc}")
            candidates = st.session_state.get("report_candidates")
            if candidates:
                candidate = st.selectbox("候選模型", candidates)
                if st.button("測試報告格式", help="向 Google 發送一次小型請求，會使用 API 配額。"):
                    try:
                        commentary({"用途": "測試四項摘要的 JSON 格式", "案件數": 0}, model=candidate)
                    except errors as exc:
                        if candidate in verified:
                            verified.remove(candidate)
                        st.error(f"本次測試失敗。{exc}")
                    else:
                        if candidate not in verified:
                            verified.append(candidate)
                        st.success(f"{candidate} 已通過，可在下方選用。")
            elif candidates == []:
                st.info("目前查無候選文字模型。")
        options = list(dict.fromkeys(([model] if model else []) + verified))
        if options:
            model = st.selectbox("本次報告模型", options, format_func=lambda m:
                                 m + ("（已通過測試）" if m in verified else "（專案預設）"))
    st.caption("執行後會更新 MySQL，並依全部已收錄案件產生報告。")
    if st.button("執行 Analysis Agent", type="primary"):
        with st.status("分析執行中", expanded=True) as progress:
            try:
                run_agent(source == "金管會線上 RSS", ai, st.write, model=model)
            except errors as exc:
                progress.update(label="執行中斷，請查看最後成功步驟", state="error")
                st.error(str(exc))
            else:
                progress.update(label="完成，報告已儲存", state="complete")
    if REPORT.is_file():
        report = REPORT.read_text(encoding="utf-8")
        st.download_button("下載最新 Markdown", report, "latest_report.md", "text/markdown")
        st.markdown(report)
    else:
        st.info("尚無報告。設定 MySQL 後即可執行，Gemini 金鑰可在 .env 設定。")
else:
    source = st.sidebar.radio("瀏覽資料", ["隨附官方快照", "MySQL 歷史庫"],
                              index=int(bool(os.getenv("MYSQL_DATABASE"))))
    try:
        if source == "MySQL 歷史庫":
            with connection() as conn:
                df = frame(read_cases(conn))
            if df.empty:
                st.info("資料庫目前沒有案件。請到 AI Analysis Agent 執行第一次匯入。")
                st.stop()
            st.caption(f"最近一次案件異動（台北時間） {df.updated_at.max()}")
        else:
            df = frame(load_cases())
            st.caption("金管會重大裁罰案件快照 · 擷取於 2026-11-28 · 僅收錄可辨識受處分銀行的公告")
        df = filters(df)
        if page == "Dashboard":
            dashboard(df)
        else:
            explorer(df)
    except errors as exc:
        st.error(f"資料讀取失敗。請檢查來源與 .env 設定。{exc}")
