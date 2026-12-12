import unittest
from stable_gate import check


class StableGate(unittest.TestCase):
    def test_exact_qualification(self):
        tag = "MatriX.152.Flow-v1.6.0"
        record = dict(release_target=tag, publication_policy=dict(requested_release=tag, owner_authorized=True),
                      stable_approved=True, remaining=[],
                      evidence=[dict(source_commit="source", tag=tag, status="passed")])
        args = [record, tag, "source", ["RELEASE_ACCEPTANCE.json"], "head",
                [dict(headSha="head", conclusion="success")]]
        check(*args)
        for i, bad in [(1, "another-tag"), (2, "older"), (3, ["web", "RELEASE_ACCEPTANCE.json"]),
                       (4, "older"), (5, []), (5, [dict(headSha="head", conclusion="failure")]),
                       (0, dict(record, remaining=["android"])), (0, dict(record, stable_approved=False))]:
            with self.subTest(i=i), self.assertRaises(ValueError):
                check(*(args[:i] + [bad] + args[i+1:]))
