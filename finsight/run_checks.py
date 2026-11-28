"""保存本機 RSS 檢查歷程，獨立於 MySQL，使連線失敗也能留下紀錄。"""
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sqlite3

LOG = Path(__file__).resolve().parents[1] / "reports" / "checks.sqlite3"


def record(success, counts=None, path=LOG):
    path.parent.mkdir(parents=True, exist_ok=True)
    at = datetime.now(timezone(timedelta(hours=8))).isoformat(timespec="microseconds")
    with closing(sqlite3.connect(path, timeout=30)) as db, db:
        db.execute("""CREATE TABLE IF NOT EXISTS checks (
            id INTEGER PRIMARY KEY, time TEXT NOT NULL, success INTEGER NOT NULL,
            added INTEGER, updated INTEGER)""")
        db.execute("INSERT INTO checks(time,success,added,updated) VALUES(?,?,?,?)",
                   (at, success, counts["新增"] if counts else None, counts["更新"] if counts else None))


def summary(path=LOG):
    result = dict(latest=None, last_success=None)
    if path.exists():
        with closing(sqlite3.connect(path, timeout=30)) as db:
            db.row_factory = sqlite3.Row
            for key, condition in (("latest", ""), ("last_success", "WHERE success=1")):
                row = db.execute(f"SELECT time,success,added,updated FROM checks {condition} ORDER BY time DESC,id DESC LIMIT 1").fetchone()
                if row:
                    result[key] = dict(row, success=bool(row["success"]))
    return result
