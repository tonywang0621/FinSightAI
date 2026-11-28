from contextlib import nullcontext
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

from scripts import pull_cases


class PullCasesTest(unittest.TestCase):
    def test_failure_catchup_replay_and_lock(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / 'sync.sqlite3'
            with patch.object(pull_cases, 'fetch_snapshot', return_value=('v1', [])), \
                 patch.object(pull_cases, 'connection', return_value=nullcontext(None)), \
                 patch.object(pull_cases, 'save_cases') as save:
                save.return_value = {'新增': 1, '更新': 1, '相同': 1}
                pull_cases.synchronize(path)
                with patch.object(pull_cases, 'fetch_snapshot', side_effect=RuntimeError('HTTP 503')):
                    with self.assertRaises(RuntimeError):
                        pull_cases.synchronize(path)
                save.side_effect = OSError('offline')
                with self.assertRaises(RuntimeError):
                    pull_cases.synchronize(path)
                save.side_effect = None
                save.return_value = {'新增': 0, '更新': 0, '相同': 3}
                pull_cases.synchronize(path)
                with sqlite3.connect(path) as db:
                    rows = db.execute('SELECT version,added,updated,unchanged,error FROM runs ORDER BY id').fetchall()
                    self.assertEqual(rows, [('v1',1,1,1,None),(None,None,None,None,'HTTP 503'),
                                            (None,None,None,None,'OSError'),('v1',0,0,3,None)])
                    db.execute('BEGIN IMMEDIATE')
                    pull_cases.synchronize(path)
                    self.assertEqual(save.call_count, 3)
                db.close()
