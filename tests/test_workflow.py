"""使用隨附官方快照核對欄位與統計邊界，不需要服務帳密。"""
import json
import unittest
from unittest.mock import patch, Mock
import xml.etree.ElementTree as ET
from finsight.agent import commentary
from finsight.analysis import frame, metrics
from finsight.data_loader import SNAPSHOT, load_cases, parse_feed


class WorkflowTests(unittest.TestCase):
    def test_official_snapshot(self):
        rows = load_cases()
        self.assertEqual(len({r["case_id"] for r in rows}), 7)
        self.assertEqual(metrics(frame(rows))["已知罰鍰總額"], "88,000,000 元")
        self.assertEqual(metrics(frame(rows))["涉及機構"], 6)

    def test_unknown_fine_and_date(self):
        feed = ET.parse(SNAPSHOT)
        for item in feed.findall("./channel/item"):
            item.find("title").text = "處分公告"
            item.find("description").text = "受處分人：合作金庫商業銀行股份有限公司"
        rows = parse_feed(ET.tostring(feed.getroot()))
        self.assertTrue(rows)
        self.assertTrue(all(row["penalty_date"] is None for row in rows))
        self.assertEqual(metrics(frame(rows))["平均罰鍰"], "未提供")
        self.assertEqual(metrics(frame(rows))["已知罰鍰總額"], "未提供")

    @patch.dict("os.environ", {"GEMINI_API_KEY": "test-only", "GEMINI_MODEL": "test-model"})
    @patch("finsight.agent.requests.post")
    def test_model_response_contract(self, post):
        result = dict(summary="摘要", issues="議題", trend="趨勢", next="研究方向")
        response = Mock()
        post.return_value = response
        response.json.return_value = {"candidates": [{"content": {"parts": [{"text": json.dumps(result)}]}}]}
        self.assertEqual(commentary({"收錄案件": 7}), result)
        response.json.return_value = {"candidates": []}
        with self.assertRaises(ValueError):
            commentary({"收錄案件": 7})
