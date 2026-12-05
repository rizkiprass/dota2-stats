import json
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from api.highlight_video import InvalidHighlight, validate_video


class HighlightVideoTests(unittest.TestCase):
    def setUp(self):
        self.file = tempfile.NamedTemporaryFile()
        Path(self.file.name).write_bytes(b"video")
        self.addCleanup(self.file.close)

    def probe(self, duration=30, codec="h264", container="mov,mp4,m4a,3gp,3g2,mj2"):
        return subprocess.CompletedProcess([], 0, stdout=json.dumps({
            "format": {"format_name": container, "duration": str(duration)},
            "streams": [{"codec_type": "video", "codec_name": codec}],
        }).encode())

    @patch("api.highlight_video.subprocess.run")
    def test_valid_clip_and_duration_limit(self, run):
        run.return_value = self.probe(duration=60)
        self.assertEqual(validate_video(self.file.name)["duration"], 60)
        run.return_value = self.probe(duration=60.1)
        with self.assertRaises(InvalidHighlight):
            validate_video(self.file.name)

    @patch("api.highlight_video.subprocess.run")
    def test_rejects_other_codecs_and_invalid_probe(self, run):
        run.return_value = self.probe(codec="hevc")
        with self.assertRaises(InvalidHighlight):
            validate_video(self.file.name)
        run.return_value = subprocess.CompletedProcess([], 0, stdout=b"not json")
        with self.assertRaises(InvalidHighlight):
            validate_video(self.file.name)

    @patch("api.highlight_video.subprocess.run")
    def test_rejects_nonfinite_duration(self, run):
        run.return_value = self.probe(duration="nan")
        with self.assertRaises(InvalidHighlight):
            validate_video(self.file.name)


if __name__ == "__main__":
    unittest.main()
