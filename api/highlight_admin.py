"""Remove a published highlight and reclaim its reserved storage."""
import argparse
import re

import boto3

from highlight_store import HighlightStore


def delete_highlight(s3, bucket, clip_id):
    if not re.fullmatch(r"[0-9a-f]{32}", clip_id):
        raise ValueError("Invalid highlight ID")
    store = HighlightStore(s3, bucket)

    def mark(manifest):
        clip = manifest["clips"].get(clip_id)
        if not clip:
            raise ValueError("Highlight not found")
        clip["deleting"] = True
    store.update(mark)
    s3.delete_object(Bucket=bucket, Key=f"videos/{clip_id}.mp4")

    def remove(manifest):
        clip = manifest["clips"].get(clip_id)
        if clip and clip.get("deleting"):
            del manifest["clips"][clip_id]
    store.update(remove)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bucket", required=True)
    parser.add_argument("--profile", default="pras-sandbox")
    parser.add_argument("clip_id")
    args = parser.parse_args()
    session = boto3.Session(profile_name=args.profile)
    delete_highlight(session.client("s3"), args.bucket, args.clip_id)
    print(f"Deleted highlight {args.clip_id}")


if __name__ == "__main__":
    main()
