"""Validate a locally downloaded highlight before it is made public."""

from __future__ import annotations

import json
import math
import os
import subprocess
from typing import Any

MAX_VIDEO_BYTES = 50 * 1024 * 1024
MAX_DURATION_SECONDS = 60


class InvalidHighlight(ValueError):
    """A video cannot be published as a highlight."""


def validate_video(path: str) -> dict[str, Any]:
    size = os.path.getsize(path)
    if not 0 < size <= MAX_VIDEO_BYTES:
        raise InvalidHighlight("Video must be between 1 byte and 50 MB.")

    try:
        result = subprocess.run(
            ["ffprobe", "-v", "error", "-show_format", "-show_streams", "-of", "json", path],
            capture_output=True,
            check=True,
            timeout=30,
        )
        data = json.loads(result.stdout)
        fmt = data["format"]
        duration = float(fmt["duration"])
        streams = data["streams"]
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired, json.JSONDecodeError,
            KeyError, TypeError, ValueError) as exc:
        raise InvalidHighlight("The video could not be read.") from exc

    formats = fmt.get("format_name", "").split(",")
    videos = [stream for stream in streams if stream.get("codec_type") == "video"]
    if "mp4" not in formats or len(videos) != 1 or videos[0].get("codec_name") != "h264":
        raise InvalidHighlight("Use an MP4 file containing H.264 video.")
    if not math.isfinite(duration) or duration <= 0 or duration > MAX_DURATION_SECONDS:
        raise InvalidHighlight("Video must be 60 seconds or shorter.")
    return {"size": size, "duration": duration}
