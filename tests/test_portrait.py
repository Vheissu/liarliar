import itertools

import numpy as np

from server.portrait import FACE_AREA, follow


def face(x, y=4000, w=1200, h=3000):
    return np.array(
        [
            [x - w // 2, y - h // 2],
            [x + w // 2, y - h // 2],
            [x + w // 2, y + h // 2],
            [x - w // 2, y + h // 2],
        ]
    )


def test_pan_smooths_jitter_and_holds_through_missing_frames():
    samples = [face(3000 + 55 * i + 80 * (-1) ** i) for i in range(70)]
    samples[10:13] = [None] * 3
    frames = follow(1280, 720, samples, [False] * len(samples), 30)
    assert len(frames) == len(samples)
    assert frames[0].x - frames[-1].x > 1000
    assert max(abs(a.x - b.x) for a, b in itertools.pairwise(frames)) < 28
    assert len({v.width for v in frames}) == 1


def test_cut_resets_pan_and_no_face_falls_back_to_centre():
    samples = [face(4400)] * 12 + [face(5500)] * 12 + [None] * 4
    crops = follow(1280, 720, samples, [i in {12, 24} for i in range(len(samples))], 30)
    assert crops[0] == crops[11] and crops[12] == crops[23]
    assert crops[11].x - crops[12].x > 300
    assert abs(crops[-1].x + crops[-1].width / 2 - 540) <= 1
    jump = follow(1280, 720, [face(2000), face(8000)], [False] * 2, 30)
    assert jump[0].x - jump[1].x > 1800


def test_portrait_projection_keeps_face_in_frame_and_tracks_pixels():
    x0, y0, x1, y1 = FACE_AREA
    for w, h in [(1280, 720), (720, 1280), (720, 720), (540, 1640)]:
        for box in [face(800), face(9200), face(5000, 4700, 3600, 7200)]:
            crop = follow(w, h, [box], [False], 30)[0]
            pts = crop.project(range(4), box)
            assert all(
                x0 - 1 <= x <= x1 + 1 and y0 - 1 <= y <= y1 + 1 for x, y in pts.values()
            )
            image = np.zeros((h, w, 3), np.uint8)
            x, y = box[0] * [w / 10000, h / 10000]
            image[round(y) - 3 : round(y) + 4, round(x) - 3 : round(x) + 4] = 255
            result = crop.crop(image)
            assert result.shape == (1920, 1080, 3)
            x, y = pts[0]
            assert result[y, x, 0] > 220


def test_slight_vertical_drift_does_not_reveal_a_moving_border():
    samples = [face(4800, y) for y in range(3900, 4100, 10)]
    crops = follow(1280, 720, samples, [False] * len(samples), 30)
    assert len({c.y for c in crops}) == 1
    assert all(c.y <= 0 and c.y + c.height >= 1920 for c in crops)
