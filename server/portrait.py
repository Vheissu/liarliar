"""Follow the measured face with a fixed zoom per shot and smoothed pans."""

from dataclasses import dataclass

import cv2
import numpy as np

SIZE = WIDTH, HEIGHT = (1080, 1920)
# Reserve the top for the score and the area below the chin for subtitles.
FACE_AREA = (95, 384, 905, 1045)


@dataclass(frozen=True)
class Framing:
    width: int
    height: int
    x: int
    y: int

    def project(self, points, markers):
        return {
            k: (
                self.x + round(int(u) * self.width / 10000),
                self.y + round(int(v) * self.height / 10000),
            )
            for k, (u, v) in zip(points, markers, strict=True)
        }

    def crop(self, source):
        h, w = source.shape[:2]
        sx, sy = self.width / w, self.height / h
        # Resample only the visible area. Replicate half-pixel edge samples.
        result = cv2.warpAffine(
            source,
            np.array([[sx, 0, self.x], [0, sy, self.y]], float),
            SIZE,
            flags=cv2.INTER_LINEAR,
            borderMode=cv2.BORDER_REPLICATE,
        )
        if (
            self.x <= 0
            and self.y <= 0
            and self.x + self.width >= WIDTH
            and self.y + self.height >= HEIGHT
        ):
            return result
        # For extreme close-ups, fill only the margins with softened footage
        # so the entire face fits without squeezing or stretching the speaker.
        scale = max(90 / w, 160 / h)
        thumb = cv2.resize(
            source,
            (max(90, round(w * scale)), max(160, round(h * scale))),
            interpolation=cv2.INTER_AREA,
        )
        left = (thumb.shape[1] - 90) // 2
        top = (thumb.shape[0] - 160) // 2
        fill = cv2.GaussianBlur(thumb[top : top + 160, left : left + 90], (0, 0), 9)
        fill = cv2.resize(cv2.convertScaleAbs(fill, alpha=0.54), SIZE)
        a, b = max(0, self.x), min(WIDTH, self.x + self.width)
        c, d = max(0, self.y), min(HEIGHT, self.y + self.height)
        fill[c:d, a:b] = result[c:d, a:b]
        return fill


def _pan(values, radius):
    # A symmetric kernel follows motion without introducing tracking lag.
    kernel = np.hanning(radius * 2 + 3)[1:-1]
    return np.convolve(
        np.pad(values, radius, mode="edge"), kernel / kernel.sum(), mode="valid"
    )


def _position(target, minimum, maximum, source, screen):
    # Prefer edge-to-edge video. Keep visible landmarks inside the safe
    # area even when this requires showing some background at one edge.
    edge = screen - source
    return round(np.clip(np.clip(target, min(edge, 0), max(edge, 0)), minimum, maximum))


def _shot(boxes, width, height, fps):
    valid = [i for i, b in enumerate(boxes) if b is not None]
    fill = max(WIDTH / width, HEIGHT / height)
    if not valid:
        w, h = round(width * fill), round(height * fill)
        return [Framing(w, h, (WIDTH - w) // 2, (HEIGHT - h) // 2)] * len(boxes)
    known = np.array([boxes[i] for i in valid])
    # Hold at the ends of a track and interpolate missing observations within it.
    left, top, right, bottom = [
        np.interp(np.arange(len(boxes)), valid, v) for v in known.T
    ]
    x0, y0, x1, y1 = FACE_AREA
    # Allow small head movements without bobbing the whole image. A slight
    # zoom can hide the edge of the video when the speaker sits low or high.
    limit = min((x1 - x0 - 32) / max(right - left), (y1 - y0 - 32) / max(bottom - top))
    cover = max(
        fill, y0 / max(1, min(top)), (HEIGHT - y1) / max(1, height - max(bottom))
    )
    zoom = min(fill, limit)
    if cover <= min(fill * 1.12, limit) and cover * (max(bottom) - min(top)) <= y1 - y0:
        zoom = cover
    w, h = round(width * zoom), round(height * zoom)
    dx = (x0 + x1) / 2 - _pan((left + right) / 2, round(fps * 0.32)) * w / width
    dy = (y0 + y1) / 2 - _pan((top + bottom) / 2, round(fps * 0.32)) * h / height
    low, high = y0 - top * h / height, y1 - bottom * h / height
    if max(low) <= min(high):
        # One vertical offset keeps the entire shot in bounds.
        y = [_position(np.median(dy), max(low), min(high), h, HEIGHT)] * len(boxes)
    else:
        y = np.rint(np.clip(dy, low, high)).astype(int)
    return [
        Framing(
            w,
            h,
            _position(
                dx[i], x0 - left[i] * w / width, x1 - right[i] * w / width, w, WIDTH
            ),
            int(y[i]),
        )
        for i in range(len(boxes))
    ]


def follow(width, height, markers, cuts, fps):
    """One transform per output frame. Never pan between different faces."""
    frames = []
    shot = []
    previous = None
    for face, cut in zip(markers, cuts, strict=True):
        box = None
        if face is not None:
            visible = face[np.any(face != 0, axis=1)].astype(float) * [
                width / 10000,
                height / 10000,
            ]
            if len(visible) >= 4:
                a, b = visible.min(axis=0)
                c, d = visible.max(axis=0)
                if c - a >= 8 and d - b >= 8:
                    box = (a, b, c, d)
        if previous is not None and box is not None:
            x, y, r, s = previous
            # Catch a switch even when the edit detector missed the cut.
            cut = (
                cut
                or abs(a + c - x - r) > 1.5 * max(c - a, r - x)
                or abs(b + d - y - s) > 1.5 * max(d - b, s - y)
                or not 0.58 < (c - a) / (r - x) < 1.72
            )
        if cut and shot:
            frames.extend(_shot(shot, width, height, fps))
            shot = []
            previous = None
        shot.append(box)
        if box is not None:
            previous = box
    frames.extend(_shot(shot, width, height, fps))
    return frames
