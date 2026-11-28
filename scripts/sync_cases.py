"""Collect official RSS, or reconcile MySQL and published cases for the initial import."""
import argparse
from datetime import datetime, timezone
import json
import os
from uuid import uuid4

import requests

from finsight.data_loader import FIELDS, ROOT, load_cases


def seed_rows(snapshot_only):
    snapshot = json.loads((ROOT / "public_site/dist/published.json").read_text())["cases"]
    merged = {row["case_id"]: row for row in snapshot}
    if not snapshot_only:
        from finsight.database import connection, read_cases
        with connection() as conn:
            merged.update((row["case_id"], row) for row in read_cases(conn))
    return list(merged.values())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["rss", "seed", "snapshot"])
    parser.add_argument("--backup", type=str, help="seed from a saved published.json instead of local MySQL")
    args = parser.parse_args()
    endpoint = os.environ["FINSIGHT_SITE_URL"].rstrip("/") + "/api/case-sync"
    headers = {"Authorization": "Bearer " + os.environ["CASE_SYNC_TOKEN"]}
    def publish(kind, rows):
        clean = [{k: row[k] for k in FIELDS} for row in rows]
        for row in clean:
            if row["fine_amount"] is not None:
                row["fine_amount"] = int(row["fine_amount"])
        payload = {"kind": kind, "id": str(uuid4()), "time": started, "rows": clean}
        response = requests.post(endpoint, data=json.dumps(payload, default=str).encode(),
                                 headers={**headers, "Content-Type": "application/json"},
                                 timeout=60, allow_redirects=False)
        response.raise_for_status()
        print(json.dumps(response.json(), ensure_ascii=False))

    started = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
    if args.mode == "rss":
        try:
            rows = load_cases(live=True)
        except Exception:
            publish("failed", [])
            raise
        publish("rss", rows)
    else:
        if args.backup:
            with open(args.backup, encoding="utf8") as backup:
                rows = json.load(backup)["cases"]
        else:
            rows = seed_rows(args.mode == "snapshot")
        publish("seed", rows)


if __name__ == "__main__":
    main()
