"""Frame measurements and timestamps for the local signal monitor."""

import hashlib
import io
import json
import math
import os
import subprocess
import threading
import urllib.request
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np
import parselmouth

from .hands import Wrists
from .settings import DATA, MediaError

vision = mp.tasks.vision
# Indices are retained in the output so the player can address individual landmarks.
POINTS = [
    10,
    109,
    67,
    103,
    54,
    127,
    234,
    93,
    132,
    58,
    172,
    150,
    176,
    148,
    152,
    377,
    400,
    379,
    397,
    288,
    361,
    323,
    454,
    356,
    284,
    332,
    297,
    338,
    70,
    105,
    107,
    336,
    334,
    300,
    33,
    160,
    158,
    133,
    153,
    144,
    362,
    385,
    387,
    263,
    373,
    380,
    468,
    473,
    9,
    168,
    6,
    195,
    1,
    98,
    327,
    61,
    39,
    0,
    269,
    291,
    321,
    17,
    91,
    13,
    14,
    50,
    280,
    205,
    425,
    116,
    345,
    151,
    199,
]
BASE = "https://storage.googleapis.com/mediapipe-models"
MODELS = {
    "face": (
        "face_landmarker/face_landmarker",
        "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff",
    ),
    "pose": (
        "pose_landmarker/pose_landmarker_lite",
        "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a",
    ),
}


def model_path(name):
    target = DATA / "models" / (name + ".task")
    target.parent.mkdir(exist_ok=True, parents=True)
    location, digest = MODELS[name]
    if not target.exists() or hashlib.sha256(target.read_bytes()).hexdigest() != digest:
        try:
            with urllib.request.urlopen(
                f"{BASE}/{location}/float16/1/{name}_landmarker{'_lite' if name == 'pose' else ''}.task",
                timeout=60,
            ) as req:
                data = req.read()
            if hashlib.sha256(data).hexdigest() != digest:
                raise MediaError("The tracking model failed its integrity check.")
            target.write_bytes(data)
        except OSError as exc:
            raise MediaError(
                "Couldn’t load the tracking models. Check your connection and try again."
            ) from exc
    return str(target)


def pitch_and_wave(path: Path):
    if not path.exists():
        return np.array([]), np.array([]), []
    sound = parselmouth.Sound(str(path))
    if sound.duration < 0.06:
        return np.array([]), np.array([]), []
    pitch = sound.to_pitch(time_step=0.01, pitch_floor=70, pitch_ceiling=450)
    data = sound.values[0]
    # Twenty bars a second keeps speech readable when zoomed in, up to half an hour.
    bars = min(36000, max(3600, sound.duration * 20))
    step = max(1, math.ceil(len(data) / bars))
    rms = np.sqrt(
        np.mean(
            np.square(np.pad(data, (0, -len(data) % step)).reshape(-1, step)), axis=1
        )
    )
    scale = max(0.0001, np.percentile(rms, 98))
    waveform = np.rint(100 * np.minimum(1, rms / scale) ** 0.68).astype(int).tolist()
    return pitch.xs(), pitch.selected_array["frequency"], waveform


def eye_position(points, width, height):
    """Mean lateral iris displacement as a percentage of visible eye width."""
    values = []
    for left, right, top, bottom, iris in [
        (33, 133, 159, 145, 468),
        (362, 263, 386, 374, 473),
    ]:
        a, b, p = points[left], points[right], points[iris]
        x, y = (b.x - a.x) * width, (b.y - a.y) * height
        span = math.hypot(x, y)
        if span < 8 or (points[bottom].y - points[top].y) * height < 0.12 * span:
            return None
        ratio = ((p.x - a.x) * width * x + (p.y - a.y) * height * y) / span**2
        if not 0 <= ratio <= 1:
            return None
        values.append(100 * (ratio - 0.5))
    return round(sum(values) * 0.5, 2)


def shoulder_speed(result, history, t, width, height):
    if not result.pose_landmarks:
        history.clear()
        return None
    a, b = result.pose_landmarks[0][11:13]
    if min(a.visibility, b.visibility, a.presence, b.presence) < 0.55:
        history.clear()
        return None
    centre = ((a.x + b.x) * width / 2, (a.y + b.y) * height / 2)
    span = math.hypot((a.x - b.x) * width, (a.y - b.y) * height)
    if span < 30:
        history.clear()
        return None
    while history and t - history[0][0] > 0.20:
        history.popleft()
    history.append((t, centre))
    then, previous = history[0]
    if t - then < 0.08:
        return None
    distance = math.dist(previous, centre) / span
    if distance > 0.5:
        history.clear()
        return None
    return round(distance * 100 / (t - then), 2)


def timestamps(path):
    # The playback copy is MP4 with one H.264 access unit per packet. Sort by
    # presentation time, excluding discard packets from edits and preroll.
    data = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_entries",
            "packet=pts_time,flags",
            "-of",
            "json",
            str(path),
        ]
    )
    return sorted(
        float(p["pts_time"])
        for p in json.loads(data)["packets"]
        if "D" not in p.get("flags", "") and "pts_time" in p
    )


def measure(folder: Path, progress=lambda value: None):
    cv2.setNumThreads(1)
    path = folder / "video.mp4"
    times = timestamps(path)
    if not times:
        raise MediaError("The clip has no readable video frames.")
    ticks, pitch, waveform = pitch_and_wave(folder / "audio.wav")
    indices = np.searchsorted(ticks, times) if len(ticks) else None
    # Use contiguous ranges only where OpenCV can seek by a constant frame rate.
    # Variable-rate streams always decode in order, from the beginning.
    regular = (
        len(times) > 1 and np.ptp(np.diff(times)) < 0.00001 and abs(times[0]) < 0.001
    )
    workers = (
        min(4, max(1, (os.cpu_count() or 1) // 3), max(1, len(times) // 3200))
        if regular
        else 1
    )
    boundaries = np.linspace(0, len(times), workers + 1, dtype=int)
    face_path, pose_path = model_path("face"), model_path("pose")
    counts = [0] * workers
    lock = threading.Lock()

    def track(index):
        first, stop = int(boundaries[index]), int(boundaries[index + 1])

        def report(n):
            with lock:
                counts[index] = n
                progress(sum(counts) / len(times))

        return measure_range(
            path,
            times,
            first,
            stop,
            ticks,
            pitch,
            indices,
            face_path,
            pose_path,
            report,
        )

    readings = []
    with (
        ThreadPoolExecutor(workers) as pool,
        (folder / "landmarks.bin").open("wb") as out,
    ):
        for rows, landmarks in pool.map(track, range(workers)):
            readings.extend(rows)
            out.write(landmarks)
    return {"frames": readings, "points": POINTS, "wave": waveform}


def expressions(face):
    """Pitch angle and bilateral blendshape scores. Missing tracking never means open eyes."""
    if not face.face_landmarks or not face.facial_transformation_matrixes:
        return [None] * 4
    r = face.facial_transformation_matrixes[0]
    angle = round(math.degrees(math.atan2(-r[1, 2], math.hypot(r[0, 2], r[2, 2]))), 2)
    if not face.face_blendshapes:
        return [angle, None, None, None]
    scores = {c.category_name: c.score for c in face.face_blendshapes[0]}

    def bilateral(name, combine):
        a, b = scores.get(name + "Left"), scores.get(name + "Right")
        return round(combine(a, b), 3) if a is not None and b is not None else None

    jaw = scores.get("jawOpen")
    return [
        angle,
        bilateral("eyeBlink", min),
        bilateral("mouthPress", lambda a, b: (a + b) / 2),
        round(jaw, 3) if jaw is not None else None,
    ]


def measure_range(
    path, times, first, stop, ticks, pitch, indices, face_path, pose_path, progress
):
    face_opts = vision.FaceLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(model_asset_path=face_path),
        running_mode=vision.RunningMode.VIDEO,
        output_facial_transformation_matrixes=True,
        output_face_blendshapes=True,
    )
    pose_opts = vision.PoseLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(model_asset_path=pose_path),
        running_mode=vision.RunningMode.VIDEO,
    )
    capture = cv2.VideoCapture(str(path))
    # A short overlap establishes tracking state before each range boundary.
    start = max(0, first - 24)
    if start and not capture.set(cv2.CAP_PROP_POS_FRAMES, start):
        capture.release()
        raise MediaError("Couldn’t seek in this video.")
    output = io.BytesIO()
    tracking = deque()
    wrists = Wrists()
    last_time = -1
    previous = None
    readings = []
    empty = bytes(4 * len(POINTS))
    try:
        with (
            vision.FaceLandmarker.create_from_options(face_opts) as face,
            vision.PoseLandmarker.create_from_options(pose_opts) as pose,
        ):
            for n in range(start, stop):
                t = times[n]
                ok, frame = capture.read()
                if not ok:
                    raise MediaError(
                        "Video decoding stopped early. Try another copy of the clip."
                    )
                h, w = frame.shape[:2]
                if max(h, w) > 768:
                    frame = cv2.resize(
                        frame, (round(w * 768 / max(h, w)), round(h * 768 / max(h, w)))
                    )
                h, w = frame.shape[:2]
                thumb = cv2.resize(frame, (32, 18)).astype(np.int16)
                cut = previous is not None and np.mean(np.abs(previous - thumb)) > 34
                previous = thumb
                if cut:
                    tracking.clear()
                    wrists.clear()
                rgb = mp.Image(
                    image_format=mp.ImageFormat.SRGB,
                    data=cv2.cvtColor(frame, cv2.COLOR_BGR2RGB),
                )
                ms = max(last_time + 1, round(t * 1000))
                last_time = ms
                f = face.detect_for_video(rgb, ms)
                p = pose.detect_for_video(rgb, ms)
                body = shoulder_speed(p, tracking, t, w, h)
                nose = f.face_landmarks[0][1] if f.face_landmarks else None
                hands = wrists.measure(
                    p, t, w, h, (nose.x, nose.y) if nose is not None else None
                )
                if n < first:
                    continue
                eyes = yaw = hz = None
                if f.face_landmarks and f.facial_transformation_matrixes:
                    pts = f.face_landmarks[0]
                    eyes = eye_position(pts, w, h)
                    rotation = f.facial_transformation_matrixes[0]
                    yaw = round(
                        math.degrees(math.atan2(rotation[0, 2], rotation[2, 2])), 2
                    )
                    xy = np.array([(pts[i].x, pts[i].y) for i in POINTS])
                    output.write(np.rint(xy.clip(0, 1) * 10000).astype("<u2").tobytes())
                else:
                    output.write(empty)
                if indices is not None:
                    k = min(indices[n], len(pitch) - 1)
                    if k and abs(ticks[k - 1] - t) < abs(ticks[k] - t):
                        k -= 1
                    if pitch[k] > 0 and abs(ticks[k] - t) < 0.035:
                        hz = round(float(pitch[k]), 1)
                # 6–10: wrists, shoulders, hand proximity. 11–14: pitch, eyelids, lips and jaw.
                readings.append(
                    [
                        round(t, 6),
                        hz,
                        eyes,
                        yaw,
                        body,
                        int(cut),
                        *hands,
                        *expressions(f),
                    ]
                )
                if n % 96 == 0 or n + 1 == stop:
                    progress(n + 1 - first)
    finally:
        capture.release()
    return readings, output.getvalue()
