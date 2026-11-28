"""儀表板與報告共用統計口徑，缺值維持為空。"""
import pandas as pd
from finsight.data_loader import FIELDS


def frame(rows):
    df = pd.DataFrame(rows, columns=list(rows[0]) if rows else FIELDS)
    df["fine_amount"] = pd.to_numeric(df.fine_amount, errors="raise").astype("Int64")
    df["penalty_date"] = pd.to_datetime(df.penalty_date)
    return df


def money(value):
    return "未提供" if pd.isna(value) else f"{value:,.0f} 元"


def metrics(df):
    amount = df.fine_amount
    return {"收錄案件": len(df), "涉及機構": df.institution.nunique(), "金額已知": int(amount.count()),
            "已知罰鍰總額": money(amount.sum(min_count=1)), "平均罰鍰": money(amount.mean())}


def aggregate(df, by):
    grouped = df.groupby(by, sort=True)
    return pd.DataFrame({"案件數": grouped.size(), "罰鍰金額": grouped.fine_amount.sum(min_count=1)}).reset_index()
