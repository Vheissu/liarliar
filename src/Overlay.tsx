import { Info } from 'lucide-react'
import { formatValue, risk, tracks, type Analysis } from './model'

// Each chain joins neighbouring MediaPipe indices. Keeping the contour sparse leaves
// the actual eye and mouth movements visible through the overlay.
const outline = [
  10, 109, 67, 103, 54, 127, 234, 93, 132, 58, 172, 150, 176, 148, 152, 377, 400, 379, 397, 288, 361, 323,
  454, 356, 284, 332, 297, 338, 10,
]
const features = [
  [70, 105, 107],
  [336, 334, 300],
  [33, 160, 158, 133, 153, 144, 33],
  [362, 385, 387, 263, 373, 380, 362],
  [9, 168, 6, 195, 1],
  [98, 1, 327],
  [61, 39, 0, 269, 291, 321, 17, 91, 61],
  [61, 13, 291, 14, 61],
]
const mesh = [
  [103, 70, 127, 116, 33, 70, 67, 105, 109, 151, 10, 151, 338, 334, 297, 300, 284],
  [105, 151, 107, 9, 336, 151, 9],
  [332, 300, 356, 345, 263, 300],
  [105, 160, 70],
  [334, 387, 300],
  [158, 107, 133, 168, 107],
  [385, 336, 362, 168, 336],
  [133, 6, 362],
  [234, 116, 50, 33, 93, 50, 132, 205, 58],
  [454, 345, 280, 263, 323, 280, 361, 425, 288],
  [144, 50, 153, 205, 50, 98, 153],
  [373, 280, 380, 425, 280, 327, 380],
  [133, 98, 6, 327, 362],
  [195, 98, 39, 1, 0, 39],
  [195, 327, 269, 1],
  [172, 205, 61, 50],
  [397, 425, 291, 280],
  [98, 205, 39],
  [327, 425, 269],
  [58, 61, 172, 91, 150, 61],
  [288, 291, 397, 321, 379, 291],
  [176, 91, 199, 17, 148, 199, 152],
  [400, 321, 199, 377, 17],
]
const dots = [
  10, 67, 297, 127, 356, 234, 454, 132, 361, 172, 397, 152, 70, 105, 107, 336, 334, 300, 33, 133, 362, 263,
  9, 168, 1, 98, 327, 61, 0, 291, 17, 50, 280, 205, 425, 199,
]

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
    const tx = dir < 0 ? left - 80 : right + 80
    const ty = Math.min(h - 105, Math.max(64, y + dy))
    const width = metric === 'eyes' ? 132 : 135
    if (tx + dir * width < 10 || tx + dir * width > w - 10 || h > 850 || (tx < 260 && ty < 115)) return null
    const bx = dir < 0 ? tx - width : tx
    return (
      <g className="face-label" fill={spec.colour}>
        <polyline
          points={[
            [x, y],
            [x + dir * Math.abs(ty - y), ty],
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

export function Gauge({ data, explain }: { data: Analysis; explain: () => void }) {
  const { score, total, review } = risk(data.report.checks)
  const colour = score == null ? '#a7b2b6' : score < 30 ? '#7df1bd' : score < 65 ? '#ffbc6b' : '#ff897d'
  return (
    <button
      className="gauge"
      aria-label={'Claim risk ' + (score ?? 'unavailable') + '. Show calculation'}
      onClick={explain}
      title={total ? review + ' of ' + total + ' claims need review' : 'No claims checked'}
    >
      <svg viewBox="0 0 56 56" aria-hidden="true">
        {Array.from({ length: 32 }, (_, i) => (
          <path
            key={i}
            d="M28 2v6.5"
            transform={'rotate(' + (-140 + (i * 280) / 31) + ' 28 28)'}
            strokeWidth={3.2}
            stroke={score != null && i < Math.round(score * 0.32) ? colour : '#536063'}
          />
        ))}
        <path
          d="M28 28V12"
          stroke={colour}
          strokeWidth="2.4"
          strokeLinecap="round"
          transform={'rotate(' + (-140 + 2.8 * (score || 0)) + ' 28 28)'}
        />
        <circle cx={28} cy={28} r="3.3" fill={colour} />
      </svg>
      <span>
        <span className="gauge-label">
          Claim risk <Info size={12} />
        </span>
        <strong style={{ color: colour }}>{score ?? '–'}</strong>
        <span className="out-of"> / 100</span>
      </span>
    </button>
  )
}
