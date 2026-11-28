"""MySQL 歷史案件管理。每批匯入在同一筆交易內完成。"""
from contextlib import contextmanager
import os

import mysql.connector
from dotenv import load_dotenv
from finsight.data_loader import ROOT, FIELDS

load_dotenv(ROOT / ".env")


@contextmanager
def connection():
    conn = mysql.connector.connect(host=os.getenv("MYSQL_HOST", "127.0.0.1"),
        port=int(os.getenv("MYSQL_PORT", "3306")), user=os.getenv("MYSQL_USER", "finsight"),
        password=os.getenv("MYSQL_PASSWORD", ""), database=os.getenv("MYSQL_DATABASE", "finsight"),
        connection_timeout=6, unix_socket=os.getenv("MYSQL_UNIX_SOCKET"), charset="utf8mb4", time_zone="+08:00")
    try:
        with conn.cursor() as cursor:
            cursor.execute((ROOT / "database" / "mysql" / "schema.sql").read_text(encoding="utf-8"))
        yield conn
    finally:
        conn.close()


def save_cases(conn, cases):
    counts = {"新增": 0, "更新": 0, "相同": 0}
    fields = ", ".join(FIELDS)
    placeholders = ", ".join(["%s"] * len(FIELDS))
    # 使用 MySQL 原子 UPSERT。rowcount 的 0、1、2 分別代表相同、新增和更新。
    updates = ", ".join(f"{field}=VALUES({field})" for field in FIELDS[1:])
    sql = f"INSERT INTO penalties ({fields}) VALUES ({placeholders}) ON DUPLICATE KEY UPDATE {updates}"
    try:
        with conn.cursor() as cursor:
            for case in sorted(cases, key=lambda x: x["case_id"]):
                cursor.execute(sql, tuple(case[field] for field in FIELDS))
                counts[{0: "相同", 1: "新增", 2: "更新"}[cursor.rowcount]] += 1
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    return counts


def query(conn, sql):
    with conn.cursor(dictionary=True) as cursor:
        cursor.execute(sql)
        return cursor.fetchall()


def read_cases(conn):
    return query(conn, "SELECT * FROM penalties ORDER BY penalty_date DESC, case_id DESC")


def monthly_totals(conn):
    return query(conn, """SELECT DATE_FORMAT(penalty_date,'%Y-%m') AS month, COUNT(*) AS cases,
        COUNT(fine_amount) AS known, SUM(fine_amount) AS total, AVG(fine_amount) AS average
        FROM penalties WHERE penalty_date IS NOT NULL GROUP BY month ORDER BY month""")
