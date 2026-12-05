"""Validate uploaded highlights before publishing them to CloudFront."""
import os
import re
import tempfile
import time
import uuid
from urllib.parse import unquote_plus

import boto3
from botocore.exceptions import ClientError

from highlight_store import HighlightStore
from highlight_video import InvalidHighlight, validate_video

s3 = boto3.client("s3")
BUCKET = os.environ["HIGHLIGHT_BUCKET"]


def process_claimed(store, clip_id, owner):
    manifest, _ = store.read()
    reservation = manifest["reservations"].get(clip_id)
    if not reservation or reservation.get("lease_owner") != owner:
        return
    source = f"pending/{clip_id}.mp4"
    with tempfile.TemporaryDirectory() as directory:
        path = os.path.join(directory, "clip.mp4")
        s3.download_file(BUCKET, source, path)
        try:
            video = validate_video(path)
            if video["size"] != reservation["size"]:
                raise InvalidHighlight("Uploaded file size did not match the reservation.")
        except InvalidHighlight as exc:
            def reject(current):
                entry = current["reservations"].get(clip_id)
                if entry and entry.get("lease_owner") == owner:
                    entry.update(status="failed", error=str(exc))
            store.update(reject)
            return
        s3.copy_object(Bucket=BUCKET, Key=f"videos/{clip_id}.mp4",
                       CopySource={"Bucket": BUCKET, "Key": source},
                       ContentType="video/mp4", CacheControl="public, max-age=31536000, immutable",
                       MetadataDirective="REPLACE")
        store.publish(clip_id, video["duration"], owner)
        s3.delete_object(Bucket=BUCKET, Key=source)


def process(clip_id):
    store = HighlightStore(s3, BUCKET)
    owner = uuid.uuid4().hex
    if not store.claim(clip_id, owner):
        return
    try:
        process_claimed(store, clip_id, owner)
    finally:
        store.release(clip_id, owner)


def lambda_handler(event, context):
    if event.get("action") == "cleanup":
        cleanup()
        return
    for record in event.get("Records", []):
        key = unquote_plus(record["s3"]["object"]["key"])
        match = re.fullmatch(r"pending/([0-9a-f]{32})\.mp4", key)
        if match:
            process(match.group(1))


def cleanup():
    """Retry completed uploads and release expired, unused reservations."""
    store = HighlightStore(s3, BUCKET)
    manifest, _ = store.read()
    now = int(time.time())
    for clip_id, item in manifest["reservations"].items():
        if item["expires_at"] > now:
            continue
        owner = uuid.uuid4().hex
        if not store.claim(clip_id, owner, allow_failed=True):
            continue
        try:
            if item.get("status") != "failed":
                try:
                    s3.head_object(Bucket=BUCKET, Key=f"pending/{clip_id}.mp4")
                except ClientError as error:
                    if error.response["Error"]["Code"] not in ("404", "NoSuchKey", "NotFound"):
                        raise
                else:
                    process_claimed(store, clip_id, owner)
                    continue
            s3.delete_object(Bucket=BUCKET, Key=f"pending/{clip_id}.mp4")
            def remove(current):
                entry = current["reservations"].get(clip_id)
                if entry and entry.get("lease_owner") == owner and entry["expires_at"] <= now:
                    del current["reservations"][clip_id]
            store.update(remove)
        finally:
            store.release(clip_id, owner)
