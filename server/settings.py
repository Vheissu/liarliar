import json
import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")
# Jumping around a video makes the decoder print warnings that look like failures.
os.environ.setdefault("OPENCV_FFMPEG_LOGLEVEL", "8")
DATA = Path(os.getenv("LIARLIAR_DATA", ROOT / ".data")).resolve()
JOBS = DATA / "jobs"
MODEL = "gpt-6.3-astra"


class MediaError(Exception):
    """An actionable error safe to display in the player."""


def save(path: Path, data):
    temp = path.with_suffix(".tmp")
    temp.write_text(
        json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    )
    temp.replace(path)
