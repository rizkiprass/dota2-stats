"""Highlight upload tickets and public catalogue."""
import json
import os
import re

import boto3
from botocore.config import Config

from highlight_store import HighlightStore, QuotaExceeded

BUCKET = os.environ.get("HIGHLIGHT_BUCKET", "")
presigner = boto3.client("s3", config=Config(signature_version="s3v4"))


def dispatch(event, method, path, s3, response, error, authorized):
    if not BUCKET:
        return error(event, 503, "unavailable", "Highlights are not configured.")
    store = HighlightStore(s3, BUCKET)
    if method == "GET" and path == "/highlights":
        manifest, _ = store.read()
        clips = sorted((clip for clip in manifest["clips"].values() if not clip.get("deleting")), key=lambda clip: clip["created_at"], reverse=True)
        return response(event, 200, {"highlights": clips})
    if not authorized(event):
        return error(event, 401, "unauthorized", "Upload password is missing or incorrect.")
    if method == "POST" and path == "/highlights":
        try:
            data = json.loads(event.get("body") or "{}")
            title, size = data["title"], data["size"]
            clip_id = store.reserve(title, size)
        except (KeyError, TypeError, ValueError) as exc:
            code = "quota_exceeded" if isinstance(exc, QuotaExceeded) else "invalid_request"
            return error(event, 409 if isinstance(exc, QuotaExceeded) else 400, code, str(exc))
        url = presigner.generate_presigned_url("put_object", Params={
            "Bucket": BUCKET, "Key": f"pending/{clip_id}.mp4",
            "ContentType": "video/mp4", "ContentLength": size, "IfNoneMatch": "*",
        }, ExpiresIn=300)
        return response(event, 201, {"id": clip_id, "url": url, "headers": {
            "Content-Type": "video/mp4", "If-None-Match": "*",
        }})
    if method == "GET" and re.fullmatch(r"/highlights/[0-9a-f]{32}", path):
        clip_id = path.rsplit("/", 1)[1]
        manifest, _ = store.read()
        if clip_id in manifest["clips"]:
            return response(event, 200, {"status": "published"})
        if clip_id in manifest["reservations"]:
            item = manifest["reservations"][clip_id]
            return response(event, 200, {"status": item.get("status", "processing"), "error": item.get("error")})
        return error(event, 404, "not_found", "Highlight not found.")
    return error(event, 404, "not_found", "Highlight route not found.")
