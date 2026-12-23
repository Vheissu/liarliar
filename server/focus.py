"""Link appearances of the tracked face within one recording. No names or gallery."""

import hashlib
import json
import threading
import urllib.request
from bisect import bisect_right
from functools import lru_cache
from itertools import pairwise
from pathlib import Path

import cv2
import numpy as np

from .settings import DATA, MediaError, save

URL = (
    "https://media.githubusercontent.com/media/opencv/opencv_zoo/"
    "48b10fa505aeb51fbd127fc60a5c660040e823b7/models/face_recognition_sface/"
    "face_recognition_sface_2021dec.onnx"
)
DIGEST = "0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79"
LOCK = threading.Lock()


def model():
    path = DATA / "models" / "sface.onnx"
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists() or hashlib.sha256(path.read_bytes()).hexdigest() != DIGEST:
        try:
            with urllib.request.urlopen(URL, timeout=90) as source:
                data = source.read()
        except OSError as error:
            raise MediaError(
                "Couldn’t download the local face matching model. Check your connection."
            ) from error
        if hashlib.sha256(data).hexdigest() != DIGEST:
            raise MediaError("The face matching model failed its integrity check.")
        path.write_bytes(data)
    return cv2.FaceRecognizerSF.create(str(path), "")


def spans(frames, landmarks, points, width):
    """One representative per short run, split on loss, abrupt movement and edits."""
    left, right = (landmarks[:, points.index(k)] for k in (234, 454))
    centre = (left + right) / 2
    size = np.linalg.norm(right - left, axis=1)
    valid = np.isfinite(frames[:, 3]) & (size * width >= 34)
    crossed = np.linalg.norm(np.diff(centre, axis=0), axis=1) > 0.48 * np.maximum(
        size[1:], size[:-1]
    )
    resized = np.abs(np.diff(size)) > 0.4 * np.maximum(size[1:], size[:-1])
    split = (
        (frames[1:, 5] > 0)
        | (np.diff(frames[:, 0]) > 0.25)
        | (valid[1:] != valid[:-1])
        | crossed
        | resized
    )
    starts = np.r_[0, np.flatnonzero(split) + 1, len(frames)]
    for a, b in pairwise(starts):
        if not valid[a]:
            continue
        while a < b:
            end = min(b, np.searchsorted(frames[:, 0], frames[a, 0] + 3))
            segment = frames[a:end]
            # Prefer a frontal pose away from the cut, with both eyes visible.
            distance = np.abs(np.arange(end - a) - (end - a - 1) / 2) / max(end - a, 1)
            cost = np.abs(segment[:, 3]) + 12 * distance + 8 * np.isnan(segment[:, 2])
            best = a + int(np.argmin(cost))
            yield int(a), int(end), int(best)
            a = end


def features(folder, frames, points, width):
    file = folder / "landmarks.bin"
    xy = (
        np.fromfile(file, dtype="<u2")
        .reshape(len(frames), len(points), 2)
        .astype(np.float32)
        / 10000
    )
    ids = [points.index(k) for k in (33, 133, 362, 263, 1, 61, 291)]
    recogniser = model()
    capture = cv2.VideoCapture(str(folder / "video.mp4"))
    next_index = 0
    try:
        for a, b, best in spans(frames, xy, points, width):
            while next_index < best:
                if not capture.grab():
                    raise MediaError("Couldn’t read the tracked frames.")
                next_index += 1
            ok, frame = capture.read()
            next_index += 1
            if not ok:
                raise MediaError("The video ended before the face track.")
            h, w = frame.shape[:2]
            p = xy[best, ids] * [w, h]
            face = np.array(
                [0, 0, w, h, *p[:2].mean(0), *p[2:4].mean(0), *p[4:].ravel()],
                dtype=np.float32,
            )
            crop = recogniser.alignCrop(frame, face)
            vector = recogniser.feature(crop).ravel().copy()
            norm = np.linalg.norm(vector)
            if norm > 0:
                yield a, b, vector / norm
    finally:
        capture.release()


def group(features):
    # Use unit centroids rather than letting a single bad frame link two tracks.
    centres = []
    counts = []
    runs = []
    for a, b, vector in features:
        sims = np.asarray(centres) @ vector if centres else np.array([])
        if len(sims) and sims.max() >= 0.48:
            index = int(np.argmax(sims))
            merged = centres[index] * counts[index] + vector
            centres[index] = merged / np.linalg.norm(merged)
            counts[index] += 1
        else:
            index = len(centres)
            centres.append(vector)
            counts.append(1)
        if runs and runs[-1][2] == index and runs[-1][1] == a:
            runs[-1][1] = b
        else:
            runs.append([a, b, index])
    return runs


def index_path(folder: Path):
    sample = folder.name == "sample"
    return DATA / "sample-focus.json" if sample else folder / "focus.json"


def appearance_index(folder: Path):
    # Persist only anonymous frame ranges. The descriptor vectors die with this call.
    destination = index_path(folder)
    with LOCK:
        if destination.is_file():
            return json.loads(destination.read_text())
        data = json.loads((folder / "signals.json").read_text())
        # The worker runs this before it writes the report.
        about = folder / "report.json"
        if not about.is_file():
            about = folder / "meta.json"
        width = json.loads(about.read_text())["width"]
        frames = np.array(data["frames"], float)
        groups = group(features(folder, frames, data["points"], width))
        if folder.is_dir():
            save(destination, groups)
        return groups


def rank_people(frames, landmarks, points, runs, limit=6):
    """Everyone with real screen time, each with one clear frame to show."""
    times = frames[:, 0]
    left, right = (landmarks[:, points.index(k)] for k in (234, 454))
    size = np.linalg.norm(right - left, axis=1)
    spans_by_person = {}
    for a, b, person in runs:
        spans_by_person.setdefault(person, []).append([a, b])
    found = []
    for ranges in spans_by_person.values():
        rows = np.concatenate([np.arange(a, b) for a, b in ranges])
        edge = np.concatenate(
            [np.minimum(np.arange(b - a), np.arange(b - a)[::-1]) for a, b in ranges]
        )
        seen = frames[rows]
        # Facing the camera with open eyes, close enough, and clear of a cut.
        # Openings often run titles across a face, so prefer a later one.
        cost = (
            np.nan_to_num(np.abs(seen[:, 3]), nan=90)
            + 20 * np.isnan(seen[:, 2])
            + 10 * (edge < 12)
            + 12 * (seen[:, 0] < 0.05 * times[-1])
            - 120 * np.minimum(size[rows], 0.12)
        )
        if frames.shape[1] > 14:
            cost += 40 * np.nan_to_num(seen[:, 12]) + 12 * np.nan_to_num(seen[:, 14])
        best = int(rows[np.argmin(cost)])
        ends = [min(b, len(times) - 1) for _, b in ranges]
        seconds = sum(
            times[end] - times[a] for (a, _), end in zip(ranges, ends, strict=True)
        )
        found.append(
            {
                "at": round(float(times[best]) + 0.0001, 4),
                "seconds": round(float(seconds), 1),
                "ranges": ranges,
            }
        )
    enough = max(4, 0.02 * sum(p["seconds"] for p in found))
    found = [p for p in found if p["seconds"] >= enough]
    return sorted(found, key=lambda p: -p["seconds"])[:limit]


@lru_cache(maxsize=4)
def ranked(folder: Path, _version: int):
    data = json.loads((folder / "signals.json").read_text())
    frames = np.array(data["frames"], float)
    landmarks = np.fromfile(folder / "landmarks.bin", dtype="<u2")
    landmarks = landmarks.reshape(len(frames), len(data["points"]), 2) / 10000
    return rank_people(frames, landmarks, data["points"], appearance_index(folder))


def people(folder: Path, find=False):
    """None until someone asks for the slow first pass."""
    path = index_path(folder)
    if not path.is_file():
        if not find:
            return None
        appearance_index(folder)
    return ranked(folder, path.stat().st_mtime_ns)


def resolve_examples(frames, duration, runs, timestamps):
    """Resolve example times against the same inclusive frame starts as the player."""
    if not timestamps:
        raise MediaError("Add a timestamp where the person is visible.")
    target = None
    times = [row[0] for row in frames]
    for value in timestamps:
        if not 0 <= value < duration:
            raise MediaError(f"{value:g}s is outside this video.")
        position = max(0, bisect_right(times, value + 0.00001) - 1)
        face = next((person for a, b, person in runs if a <= position < b), None)
        minute, seconds = divmod(value, 60)
        label = f"{int(minute):02d}:{seconds:05.2f}"
        if face is None:
            raise MediaError(f"No clear tracked face at {label}. Try a close-up.")
        if target is not None and face != target:
            raise MediaError(
                f"The face at {label} doesn’t match the first example. Choose another frame of the same person."
            )
        target = face
    return [[a, b] for a, b, person in runs if person == target]


def match(folder, timestamps):
    report = json.loads((folder / "report.json").read_text())
    frames = json.loads((folder / "signals.json").read_text())["frames"]
    if any(not 0 <= t < report["duration"] for t in timestamps) or not timestamps:
        raise MediaError("Enter timestamps within the length of the video.")
    runs = appearance_index(folder)
    return {
        "examples": timestamps,
        "ranges": resolve_examples(frames, report["duration"], runs, timestamps),
    }
