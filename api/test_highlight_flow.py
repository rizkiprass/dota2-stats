"""Exercise video validation, publication, and cleanup with real media bytes."""
import io
import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).parent))
os.environ.setdefault("AWS_DEFAULT_REGION", "us-east-1")
os.environ.setdefault("AWS_ACCESS_KEY_ID", "test")
os.environ.setdefault("AWS_SECRET_ACCESS_KEY", "test")
os.environ.setdefault("HIGHLIGHT_BUCKET", "test")

import boto3
from botocore.exceptions import ClientError

with patch.object(boto3, "client"):
    import highlight_worker
from highlight_store import HighlightStore


class Storage:
    def __init__(self):
        self.objects = {}
        self.version = 0
    def get_object(self, Bucket, Key):
        if Key not in self.objects:
            raise ClientError({"Error": {"Code": "NoSuchKey"}}, "GetObject")
        return {"Body": io.BytesIO(self.objects[Key]), "ETag": str(self.version)}
    def put_object(self, Bucket, Key, Body, **kwargs):
        if "IfNoneMatch" in kwargs and Key in self.objects or "IfMatch" in kwargs and kwargs["IfMatch"] != str(self.version):
            raise ClientError({"Error": {"Code": "PreconditionFailed"}}, "PutObject")
        self.objects[Key] = Body
        self.version += 1
    def download_file(self, Bucket, Key, Filename):
        Path(Filename).write_bytes(self.objects[Key])
    def copy_object(self, Bucket, Key, CopySource, **kwargs):
        self.objects[Key] = self.objects[CopySource["Key"]]
    def delete_object(self, Bucket, Key):
        self.objects.pop(Key, None)
    def head_object(self, Bucket, Key):
        if Key not in self.objects:
            raise ClientError({"Error": {"Code": "404"}}, "HeadObject")
        return {"ContentLength": len(self.objects[Key])}


class FlowTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.directory = tempfile.TemporaryDirectory()
        path = os.path.join(cls.directory.name, "clip.mp4")
        subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=size=64x64:rate=5", "-t", "1", "-c:v", "libx264", "-pix_fmt", "yuv420p", path], check=True)
        cls.video = Path(path).read_bytes()
    @classmethod
    def tearDownClass(cls):
        cls.directory.cleanup()
    def setUp(self):
        self.s3 = Storage()
        self.store = HighlightStore(self.s3, "test")
        self.patcher = patch.object(highlight_worker, "s3", self.s3)
        self.patcher.start()
        self.addCleanup(self.patcher.stop)
    def test_uploaded_video_is_validated_and_published(self):
        clip_id = self.store.reserve("Team fight", len(self.video))
        self.s3.objects[f"pending/{clip_id}.mp4"] = self.video
        highlight_worker.process(clip_id)
        manifest, _ = self.store.read()
        self.assertEqual(manifest["clips"][clip_id]["title"], "Team fight")
        self.assertEqual(self.s3.objects[f"videos/{clip_id}.mp4"], self.video)
        self.assertNotIn(f"pending/{clip_id}.mp4", self.s3.objects)
    def test_invalid_video_keeps_quota_until_ticket_expires(self):
        clip_id = self.store.reserve("Bad", 3)
        self.s3.objects[f"pending/{clip_id}.mp4"] = b"bad"
        highlight_worker.process(clip_id)
        manifest, _ = self.store.read()
        self.assertEqual(manifest["reservations"][clip_id]["status"], "failed")
        self.assertEqual(manifest["reservations"][clip_id]["size"], 3)
        self.assertNotIn(f"videos/{clip_id}.mp4", self.s3.objects)
    def test_expired_unused_reservation_is_released(self):
        with patch("highlight_store.time.time", return_value=time.time() - 7200):
            clip_id = self.store.reserve("Abandoned", 42)
        highlight_worker.cleanup()
        self.assertNotIn(clip_id, self.store.read()[0]["reservations"])

if __name__ == "__main__":
    unittest.main()
