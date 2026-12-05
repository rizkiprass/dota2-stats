import io
import json
import sys
import types
import unittest
from unittest.mock import patch

# Project unit tests run without AWS dependencies.
try:
    from botocore.exceptions import ClientError
except ModuleNotFoundError:
    botocore = types.ModuleType("botocore")
    exceptions = types.ModuleType("botocore.exceptions")
    class ClientError(Exception):
        def __init__(self, response, operation_name):
            self.response = response
            super().__init__(operation_name)
    exceptions.ClientError = ClientError
    sys.modules.setdefault("botocore", botocore)
    sys.modules.setdefault("botocore.exceptions", exceptions)

from api.highlight_store import ConflictError, HighlightStore, QuotaExceeded


class FakeS3:
    def __init__(self):
        self.body = None
        self.version = 0
        self.conflicts = 0

    def get_object(self, **kwargs):
        if self.body is None:
            raise ClientError({"Error": {"Code": "NoSuchKey"}}, "GetObject")
        return {"Body": io.BytesIO(self.body), "ETag": str(self.version)}

    def put_object(self, **kwargs):
        if self.conflicts:
            self.conflicts -= 1
            raise ClientError({"Error": {"Code": "PreconditionFailed"}}, "PutObject")
        if ("IfNoneMatch" in kwargs and self.body is not None) or (
            "IfMatch" in kwargs and kwargs["IfMatch"] != str(self.version)
        ):
            raise ClientError({"Error": {"Code": "PreconditionFailed"}}, "PutObject")
        self.body = kwargs["Body"]
        self.version += 1


class HighlightStoreTests(unittest.TestCase):
    def setUp(self):
        self.s3 = FakeS3()
        self.store = HighlightStore(self.s3, "bucket")

    @patch("api.highlight_store.QUOTA_BYTES", 100)
    def test_reservations_count_towards_quota_and_publication_is_idempotent(self):
        clip_id = self.store.reserve("Epic", 70)
        with self.assertRaises(QuotaExceeded):
            self.store.reserve("Another", 31)
        clip = self.store.publish(clip_id, 12.5)
        self.assertEqual(clip, self.store.publish(clip_id, 12.5))
        with self.assertRaises(QuotaExceeded):
            self.store.reserve("Another", 31)
        self.assertEqual(len(json.loads(self.s3.body)["clips"]), 1)

    def test_conditional_write_conflicts_are_retried(self):
        self.s3.conflicts = 2
        clip_id = self.store.reserve("Epic", 20)
        self.assertIn(clip_id, self.store.read()[0]["reservations"])

    def test_only_one_worker_can_claim_a_reservation(self):
        clip_id = self.store.reserve("Epic", 20)
        with patch("api.highlight_store.time.time", return_value=1000):
            self.assertTrue(self.store.claim(clip_id, "worker-a"))
            self.assertFalse(self.store.claim(clip_id, "worker-b"))
            self.store.release(clip_id, "worker-b")
            self.assertFalse(self.store.claim(clip_id, "worker-b"))
        with patch("api.highlight_store.time.time", return_value=1301):
            self.assertTrue(self.store.claim(clip_id, "worker-b"))
            with self.assertRaises(ConflictError):
                self.store.publish(clip_id, 1, "worker-a")


if __name__ == "__main__":
    unittest.main()
