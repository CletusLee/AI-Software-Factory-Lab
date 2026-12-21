"""Run with python apisix_test.py, no network or package installation."""
from copy import deepcopy
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from apisix import build, DEMO, read, write
from apisix_gate import check


class ExportTests(unittest.TestCase):
    def test_stability(self):
        registry = [*DEMO, dict(DEMO[0], host="other.gw.test", runtimeId="other", egressPort=19083)]
        config, version = build(registry, "r1", {})
        self.assertEqual((config, version), build(registry[::-1], "r1", {}))
        self.assertEqual(version["configHash"], build(registry, "r2", {})[1]["configHash"])
        self.assertNotEqual(version["configHash"], build(DEMO, "r1", {})[1]["configHash"])
        self.assertEqual(len(config["routes"]), 3)

    def test_conflicts(self):
        for change in [{"host": "ops.gw.test"}, {"host": "bad$host"}, {"egressPort": 19081},
                       {"secret": "x"}, {"environment": "uat /prod"}]:
            with self.assertRaises(ValueError):
                build([dict(DEMO[0], **change)], "r1", {})
        for entry in [{"host": "knowledge.gw.test.:443"}, {"host": "*.test"}, {}, {"hosts": ["KNOWLEDGE.GW.TEST"]},
                      {"host": "other.test", "id": "gw-version"}]:
            with self.assertRaises(ValueError):
                build(DEMO, "r1", {"routes": [entry]})
        with self.assertRaises(ValueError):
            build(DEMO * 2, "r1", {})

    def test_merge(self):
        company = {"routes": [{"host": "other.example", "uri": "/health", "priority": 10}]}
        base = deepcopy(company)
        merged, _ = build(DEMO, "r1", company)
        self.assertEqual(base, company)
        self.assertEqual(merged["routes"][:1], base["routes"])
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "apisix.yaml"
            write(path, merged)
            self.assertEqual(read(path), merged)
            for data in ["{}", "{}\n#END\n#END\n", "{\n#END\n", '{"a":0,"a":1}\n#END\n']:
                path.write_text(data)
                with self.assertRaises(ValueError):
                    read(path)

    @patch.dict(os.environ, {"CHECK": "fixture"})
    @patch("apisix_gate.negative_cases")
    def test_all_managed_hosts(self, negative):
        registry = [*DEMO, dict(DEMO[0], host="other.gw.test", runtimeId="other", egressPort=19083)]
        config, version = build(registry, "r1", {})
        cases = [dict(host=r["host"], port=9443+i, path="/agents/impact", tokenEnv="CHECK")
                 for i, r in enumerate(registry)]
        replies = iter([(200, "no-store", json.dumps(version))] +
                       [(403, None, ""), (200, "no-store", '{"id":"impact"}')] * 2)
        check(version, config["routes"], cases, None, lambda *_: next(replies), local_negative=True)
        self.assertEqual([c.args for c in negative.call_args_list],
                         [(c["host"], c["port"], None, c["path"]) for c in cases])

    @patch.dict(os.environ, {"CHECK": "fixture"})
    def test_node_gate(self):
        config, version = build(DEMO, "r1", {})
        cases = [{"host": "knowledge.gw.test", "path": "/agents/impact", "tokenEnv": "CHECK"}]

        def verify(probe=version, denied=401, allowed=200, cache="no-store", suite=cases):
            responses = iter([(200, "no-store", json.dumps(probe)), (denied, None, ""),
                              (allowed, cache, '{"id":"impact"}')])
            check(version, config["routes"], suite, None, lambda *_: next(responses))

        verify()
        for failure in [{"cache": None}, {"cache": "public"}, {"probe": {}}, {"denied": 200}, {"allowed": 503}, {"suite": []}]:
            with self.assertRaises(ValueError):
                verify(**failure)


if __name__ == "__main__":
    unittest.main()
