"""核對正式快照、不可變連結，以及失敗或重試時公開首頁的狀態。"""
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from scripts.publish import publish


class PublicationTests(unittest.TestCase):
    def setUp(self):
        self.tmp = TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.dist = self.root / "site"
        self.seed = publish("bootstrap", dist=self.dist)
        self.original = self.seed["reports"][0]
        self.first = self.dist / "reports" / (self.original["id"] + ".html")
        self.first_bytes = self.first.read_bytes()

    def draft(self, name="trial", stamp="2026-12-01T14:31:00+08:00", **changes):
        draft = dict(self.original, cases=deepcopy(self.seed["cases"]), model="tested-model",
                     generated_at=stamp, report="# 銀行裁罰分析\n\n## 1. 統計\n\n七筆裁罰公告。\n")
        draft.update(changes)
        path = self.root / (name + ".json")
        path.write_text(json.dumps(draft, ensure_ascii=False), encoding="utf-8")
        return path

    def test_official_snapshot_links(self):
        self.assertEqual(len(self.seed["reports"]), 2)
        self.assertEqual(self.seed["checks"], {"latest": None, "last_success": None})
        self.assertEqual(self.seed["batch"]["captured_at"], "2026-11-28")
        dates = sorted(r["penalty_date"] for r in self.seed["cases"])
        self.assertEqual((dates[0], dates[-1]), ("2025-12-18", "2026-08-17"))
        bank = [r for r in self.seed["cases"] if r["institution"] == "合作金庫商業銀行"]
        self.assertEqual(sorted(r["fine_amount"] for r in bank), [6000000, 12000000])
        self.assertIn("舊版報告未記錄模型", self.first_bytes.decode())
        self.assertIn('href="https://www.fsc.gov.tw/', self.first_bytes.decode())

    def test_idempotent_and_concurrent_publication(self):
        first, second = self.draft(), self.draft("second", "2026-12-02T14:31:00+08:00")
        def issue(path):
            return publish("draft", path, dist=self.dist)
        with ThreadPoolExecutor(max_workers=3) as pool:
            list(pool.map(issue, (second, first, second)))
        state = issue(first)
        self.assertEqual(len(state["reports"]), 4)
        self.assertEqual(state["reports"][0]["generated_at"], "2026-12-02T14:31:00+08:00")
        self.assertEqual(self.first.read_bytes(), self.first_bytes)
        self.assertEqual(publish("bootstrap", dist=self.dist), state)

    def test_failed_draft_preserves_published_state(self):
        path = self.dist / "published.json"
        old = path.read_bytes()
        with self.assertRaises(ValueError):
            publish("draft", self.draft(count=6), dist=self.dist)
        self.assertEqual(path.read_bytes(), old)

    def test_status_only_keeps_last_success_and_data(self):
        ok = dict(time="2026-12-02T15:00:00+08:00", success=True, added=0, updated=0)
        failed = dict(time="2026-12-02T16:00:00+08:00", success=False, added=None, updated=None)
        publish("status", dist=self.dist, checks={"latest": ok, "last_success": ok})
        state = publish("status", dist=self.dist, checks={"latest": failed, "last_success": None})
        self.assertEqual(state["cases"], self.seed["cases"])
        self.assertEqual(state["checks"], {"latest": failed, "last_success": ok})
        self.assertEqual(publish("status", dist=self.dist, checks={}), state)

    def test_html_renders_official_links_and_escapes_report_text(self):
        path = self.draft(report="# 銀行裁罰分析\n\n[不安全連結](javascript:foo) <script> X & Y\n")
        state = publish("draft", path, dist=self.dist)
        html = (self.dist / "reports" / (state["reports"][0]["id"] + ".html")).read_text(encoding="utf-8")
        self.assertNotIn("javascript:", html)
        self.assertNotIn("<script>", html)
        self.assertIn("&lt;script&gt;", html)
