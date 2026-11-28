"""Pull a complete published D1 snapshot into local MySQL."""
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
import os
import sqlite3
import sys
from urllib.parse import urlsplit

import requests

from finsight.data_loader import ROOT, FIELDS
from finsight.database import connection, save_cases

LOG = ROOT / "reports" / "mysql-sync.sqlite3"


def fetch_snapshot():
    url = os.environ["FINSIGHT_SITE_URL"].rstrip("/")
    parsed = urlsplit(url)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise ValueError("FINSIGHT_SITE_URL must be an HTTPS site URL")
    token = os.environ["CASE_READ_TOKEN"]
    if not token:
        raise ValueError("CASE_READ_TOKEN is empty")
    response = requests.get(url + "/api/case-export", headers={"Authorization": "Bearer " + token},
                            timeout=(10, 60), allow_redirects=False)
    if response.status_code != 200:
        raise RuntimeError(f"Case export returned HTTP {response.status_code}")
    data = response.json()
    rows = data["cases"]
    if (not isinstance(data["version"], str) or not data["version"] or not isinstance(rows, list)
            or len(rows) != data["count"] or not all(isinstance(r, dict) and all(k in r for k in FIELDS) for r in rows)
            or len({r["case_id"] for r in rows}) != len(rows)):
        raise ValueError("Invalid or incomplete case snapshot")
    return data["version"], rows


def synchronize(path=LOG):
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(path, timeout=0)) as log:
        try:
            log.execute("BEGIN IMMEDIATE")
        except sqlite3.OperationalError as exc:
            if exc.sqlite_errorcode == sqlite3.SQLITE_BUSY:
                print("Sync already running")
                return
            raise
        log.execute("""CREATE TABLE IF NOT EXISTS runs (
            id INTEGER PRIMARY KEY, time TEXT NOT NULL, version TEXT, added INTEGER,
            updated INTEGER, unchanged INTEGER, error TEXT)""")
        now = datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")
        try:
            version, rows = fetch_snapshot()
            with connection() as conn:
                counts = save_cases(conn, rows)
        except Exception as exc:
            # Avoid logging credentials, response bodies or raw MySQL connection details.
            reason = str(exc) if isinstance(exc, (RuntimeError, KeyError)) else type(exc).__name__
            if getattr(exc,"errno",None):
                reason += f" (MySQL {exc.errno})"
            log.execute("INSERT INTO runs(time,error) VALUES(?,?)", (now, reason))
            log.commit()
            raise RuntimeError(reason) from None
        log.execute("INSERT INTO runs(time,version,added,updated,unchanged) VALUES(?,?,?,?,?)",
                    (now, version, counts["新增"], counts["更新"], counts["相同"]))
        log.commit()
        print(f"{now} version={version} added={counts['新增']} updated={counts['更新']} unchanged={counts['相同']}")


def status():
    if not LOG.exists():
        print("No sync history")
        return
    with closing(sqlite3.connect(LOG)) as log:
        for label, condition in (("Last success", "error IS NULL"), ("Last failure", "error IS NOT NULL")):
            row = log.execute("SELECT time,version,added,updated,unchanged,error FROM runs WHERE "
                              + condition + " ORDER BY id DESC LIMIT 1").fetchone()
            print(label, row or "-")


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--status", action="store_true")
    try:
        status() if parser.parse_args().status else synchronize()
    except Exception as error:
        sys.exit(f"Sync failed: {error}")
