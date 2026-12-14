import type { Analysis } from './model'

// Both axes use percent of eye width. The midpoint of the line through the
// eye corners is the origin. Positive y points down, as in the video.
export type Eyes = { x: number; y: number; dx: number; dy: number }
export type EyeTrack = (Eyes | null)[]

export function trackEyes({
  landmarks,
  report,
  signals,
}: Pick<Analysis, 'landmarks' | 'report' | 'signals'>): EyeTrack {
  const { frames, points } = signals
  const scale = Math.min(1, 768 / Math.max(report.width, report.height))
  const sx = (report.width * scale) / 10000
  const sy = (report.height * scale) / 10000
  const sockets = [
    [33, 133, 468, 160, 158, 144, 153],
    [362, 263, 473, 385, 387, 380, 373],
  ].map((ids) => ids.map((id) => points.indexOf(id) * 2))
  if (sockets.flat().some((i) => i < 0)) return Array(frames.length).fill(null)

  function project(offset: number, indices: number[]) {
    const [a, b, iris, top1, top2, bottom1, bottom2] = indices
    for (const j of indices) {
      const x = landmarks[offset + j],
        y = landmarks[offset + j + 1]
      if (!(x > 0 && y > 0 && x < 10000 && y < 10000)) return null
    }
    // Project in pixels, so head roll and video aspect ratio don't mix axes.
    const x = (i: number) => (landmarks[offset + i] - landmarks[offset + a]) * sx
    const y = (i: number) => (landmarks[offset + i + 1] - landmarks[offset + a + 1]) * sy
    const u = x(b),
      v = y(b)
    const widthSquared = u * u + v * v
    if (widthSquared < 8 * 8) return null
    const normal = (i: number) => ((y(i) * u - x(i) * v) * 100) / widthSquared
    const opening = (normal(bottom1) + normal(bottom2) - normal(top1) - normal(top2)) / 2
    const side = ((x(iris) * u + y(iris) * v) * 100) / widthSquared - 50
    const vertical = normal(iris)
    if (opening < 12 || Math.abs(side) > 50 || Math.abs(vertical) > 30) return null
    return { x: side, y: vertical }
  }

  return frames.map((row, i) => {
    if (row[2] == null || row[3] == null || Math.abs(row[3]) > 45 || (row[12] ?? 0) >= 0.35) return null
    const offset = i * points.length * 2
    const a = project(offset, sockets[0]),
      b = project(offset, sockets[1])
    if (!a || !b) return null
    // Eyes can have different resting offsets. Compare changes per eye later.
    // Keep the original horizontal mean from before landmark quantisation.
    // The trace, overlay and gaze chart should agree on the same frame.
    return { x: row[2], y: (a.y + b.y) / 2, dx: a.x - b.x, dy: a.y - b.y }
  })
}
