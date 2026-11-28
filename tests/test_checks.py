import tempfile
import unittest
from pathlib import Path
from finsight.run_checks import record, summary


class ChecksTest(unittest.TestCase):
    def test_unchanged_check_then_failure(self):
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "checks.sqlite3"
            self.assertIsNone(summary(path)["latest"])
            record(True, {"新增": 0, "更新": 0}, path)
            success = summary(path)["latest"]
            self.assertEqual(success["added"], 0)
            record(False, path=path)
            state = summary(path)
            self.assertFalse(state["latest"]["success"])
            self.assertEqual(state["last_success"], success)
