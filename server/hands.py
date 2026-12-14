"""Estimate wrist movement relative to the shoulder midpoint in the current view."""

import math
from collections import deque


class Wrists:
    def __init__(self):
        self.history = (deque(), deque())

    def clear(self):
        for side in self.history:
            side.clear()

    @staticmethod
    def visible(point):
        return (
            0 < point.x < 1
            and 0 < point.y < 1
            and min(point.visibility, point.presence) >= 0.6
        )

    def measure(self, result, t, width, height, nose):
        if not result.pose_landmarks or nose is None:
            self.clear()
            return [None] * 5
        pose = result.pose_landmarks[0]
        a, b = pose[11:13]
        span = math.hypot((a.x - b.x) * width, (a.y - b.y) * height)
        # A face and pose tracker can latch onto different people in a wide shot.
        offset = math.hypot(
            (nose[0] - pose[0].x) * width, (nose[1] - pose[0].y) * height
        )
        if (
            span < 35
            or offset > 0.23 * span
            or not all(self.visible(pt) for pt in (pose[0], a, b))
        ):
            self.clear()
            return [None] * 5

        result = []
        for wrist, side in zip(pose[15:17], self.history, strict=True):
            if not self.visible(wrist):
                side.clear()
                result.append(None)
                continue
            point = (
                (wrist.x - (a.x + b.x) / 2) * width / span,
                (wrist.y - (a.y + b.y) / 2) * height / span,
            )
            while side and t - side[0][0] > 0.22:
                side.popleft()
            side.append((t, point))
            start, previous = side[0]
            distance = math.dist(previous, point)
            if distance > 1:
                side.clear()
                result.append(None)
            else:
                result.append(
                    round(100 * distance / (t - start), 2)
                    if t - start >= 0.12
                    else None
                )
        # Positive height changes mean that a shoulder rose towards the face.
        result.extend(round(100 * (nose[1] - pt.y) * height / span, 2) for pt in (a, b))
        near = [
            math.hypot((p.x - nose[0]) * width, (p.y - nose[1]) * height) / span
            for p in pose[15:23]
            if self.visible(p)
        ]
        result.append(round(100 * min(near), 2) if near else None)
        return result
