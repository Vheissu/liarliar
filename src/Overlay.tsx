import { formatValue, tracks, type Analysis } from './model'

// Each chain joins neighbouring MediaPipe indices. Keeping the contour sparse leaves
// the actual eye and mouth movements visible through the overlay.
import face from './face.json'
const { outline, features, mesh, dots } = face

export function Overlay({ data, current }: { data: Analysis; current: number }) {
  const { landmarks, signals, report } = data
  const offset = current * signals.points.length * 2
  if (!landmarks[offset] && !landmarks[offset + 1]) return null
  const w = 1000
  const h = (w * report.height) / report.width
  const position: Record<number, [number, number]> = {}
  signals.points.forEach((point, i) => {
    position[point] = [(landmarks[offset + 2 * i] * w) / 10000, (landmarks[offset + 2 * i + 1] * h) / 10000]
  })
  const points = (ids: number[]) => ids.map((i) => position[i].join(',')).join(' ')
  const xs = outline.map((id) => position[id][0])
  const ys = outline.map((id) => position[id][1])
  const left = Math.max(5, Math.min(...xs) - 18),
    right = Math.min(w - 5, Math.max(...xs) + 18)
  const top = Math.max(5, Math.min(...ys) - 20),
    bottom = Math.min(h - 5, Math.max(...ys) + 18)
  const bracket = Math.min(28, (right - left) / 6)
  const frame = signals.frames[current]

  function tag(id: number, metric: 'eyes' | 'head', dir: number, dy: number) {
    const spec = tracks[metric]
    const value = frame[spec.col]
    if (value == null) return null
    const [x, y] = position[id]
    const width = metric === 'eyes' ? 132 : 135
    // A small player draws labels up to 1.4 times larger. Keep that much clear
    // of the edge, and shorten the line before giving up on the label.
    const margin = width * 0.2 + 6
    const tx = dir < 0 ? Math.max(left - 80, margin + width) : Math.min(right + 80, w - margin - width)
    if (dir < 0 ? tx > left - 34 : tx < right + 34) return null
    // Leave the upper right of the video clear for the score.
    const topLimit = dir > 0 && tx + 135 > 745 ? Math.max(175, h * 0.33) : 64
    const ty = Math.min(h - 105, Math.max(topLimit, y + dy))
    if (h > 850 || (tx < 260 && ty < 115)) return null
    const bx = dir < 0 ? tx - width : tx
    return (
      <g className="face-label" fill={spec.colour}>
        <polyline
          points={[
            [x, y],
            [x + dir * Math.min(Math.abs(tx - x), Math.abs(ty - y)), ty],
            [tx, ty],
          ]
            .map((p) => p.join(','))
            .join(' ')}
          stroke={spec.colour}
          strokeWidth="1.35"
          fill="none"
        />
        <circle cx={x} cy={y} r="3.8" />
        <circle cx={x} cy={y} r="8.2" stroke={spec.colour} strokeWidth="1.25" fill="none" />
        <rect x={bx} y={ty - 17} width={width} height="34" rx="4" fill="#071013" fillOpacity=".89" />
        <text x={bx + 11} y={ty + 5.4} fontSize="15.5" fontWeight="560" fill="#f0f3f4">
          {metric === 'eyes' ? 'Eyes' : 'Head'}
        </text>
        <text
          x={bx + width - 10}
          y={ty + 5.4}
          fontSize="15.5"
          fontWeight="600"
          textAnchor="end"
          className="number"
        >
          {formatValue(metric, value)}
          {spec.unit}
        </text>
      </g>
    )
  }

  return (
    <svg aria-hidden="true" className="tracking" viewBox={'0 0 1000 ' + h}>
      <g fill="none" stroke="#91ffda" strokeLinejoin="round">
        {mesh.map((ids, i) => (
          <polyline key={i} points={points(ids)} strokeWidth=".95" opacity=".45" />
        ))}
        {[outline, ...features].map((ids, i) => (
          <polyline key={i} points={points(ids)} strokeWidth="1.3" opacity=".82" />
        ))}
        <path
          d={[
            'M',
            left + bracket,
            top,
            'h',
            -bracket,
            'v',
            bracket,
            'M',
            right - bracket,
            top,
            'h',
            bracket,
            'v',
            bracket,
            'M',
            left,
            bottom - bracket,
            'v',
            bracket,
            'h',
            bracket,
            'M',
            right,
            bottom - bracket,
            'v',
            bracket,
            'h',
            -bracket,
          ].join(' ')}
          strokeWidth="2.5"
          strokeLinecap="square"
        />
      </g>
      {dots.map((id) => (
        <circle key={id} cx={position[id][0]} cy={position[id][1]} r="2.3" fill="#baffea" />
      ))}
      <g className="eye-wide">{tag(468, 'eyes', -1, -47)}</g>
      <g className="eye-narrow">{tag(468, 'eyes', -1, 48)}</g>
      {tag(356, 'head', 1, -54)}
    </svg>
  )
}
