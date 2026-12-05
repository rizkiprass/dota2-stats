"""Atomic S3 manifest operations for highlight reservations and publication."""

from __future__ import annotations

import json
import time
import uuid
from typing import Callable

from botocore.exceptions import ClientError

QUOTA_BYTES = 10_000_000_000
RESERVATION_SECONDS = 3600
MANIFEST_KEY = "private/manifest.json"


class QuotaExceeded(ValueError):
    pass


class ConflictError(RuntimeError):
    pass


class HighlightStore:
    def __init__(self, s3, bucket):
        self.s3 = s3
        self.bucket = bucket

    def read(self):
        try:
            response = self.s3.get_object(Bucket=self.bucket, Key=MANIFEST_KEY)
        except ClientError as error:
            if error.response["Error"]["Code"] not in ("NoSuchKey", "404"):
                raise
            return {"clips": {}, "reservations": {}}, None
        return json.loads(response["Body"].read()), response["ETag"]

    def update(self, change: Callable):
        for _ in range(20):
            manifest, etag = self.read()
            result = change(manifest)
            condition = {"IfMatch": etag} if etag else {"IfNoneMatch": "*"}
            try:
                self.s3.put_object(
                    Bucket=self.bucket, Key=MANIFEST_KEY,
                    Body=json.dumps(manifest, separators=(",", ":")).encode(),
                    ContentType="application/json", **condition,
                )
                return result
            except ClientError as error:
                if error.response["Error"]["Code"] not in ("PreconditionFailed", "ConditionalRequestConflict", "412", "409"):
                    raise
        raise ConflictError("Could not update highlight manifest after concurrent changes")

    def reserve(self, title: str, size: int):
        if not isinstance(title, str) or not title.strip() or len(title) > 120:
            raise ValueError("Title must contain 1 to 120 characters.")
        if isinstance(size, bool) or not isinstance(size, int) or not 0 < size <= 50 * 1024 * 1024:
            raise ValueError("Video must be between 1 byte and 50 MB.")
        title = title.strip()
        clip_id = uuid.uuid4().hex
        now = int(time.time())

        def change(manifest):
            # Expired reservations are retained until temporary objects have been
            # removed by cleanup, so bytes already uploaded remain accounted for.
            used = sum(item["size"] for item in manifest["clips"].values())
            used += sum(item["size"] for item in manifest["reservations"].values())
            if used + size > QUOTA_BYTES:
                raise QuotaExceeded("Highlight storage is full.")
            manifest["reservations"][clip_id] = {
                "title": title, "size": size, "created_at": now,
                "expires_at": now + RESERVATION_SECONDS,
            }
            return clip_id

        return self.update(change)

    def claim(self, clip_id: str, owner: str, allow_failed: bool = False):
        now = int(time.time())

        def change(manifest):
            entry = manifest["reservations"].get(clip_id)
            if not entry or (entry.get("status") == "failed" and not allow_failed):
                return False
            if entry.get("lease_until", 0) > now:
                return False
            entry.update(lease_owner=owner, lease_until=now + 300)
            return True

        return self.update(change)

    def release(self, clip_id: str, owner: str):
        def change(manifest):
            entry = manifest["reservations"].get(clip_id)
            if entry and entry.get("lease_owner") == owner:
                entry.pop("lease_owner", None)
                entry.pop("lease_until", None)
        self.update(change)

    def publish(self, clip_id: str, duration: float, owner: str | None = None):
        def change(manifest):
            if clip_id in manifest["clips"]:
                return manifest["clips"][clip_id]
            reservation = manifest["reservations"][clip_id]
            if owner is not None and reservation.get("lease_owner") != owner:
                raise ConflictError("Highlight reservation is owned by another worker")
            del manifest["reservations"][clip_id]
            clip = {"id": clip_id, "title": reservation["title"],
                    "size": reservation["size"], "duration": duration,
                    "created_at": reservation["created_at"]}
            manifest["clips"][clip_id] = clip
            return clip
        return self.update(change)
