import type { PersonalityTraits } from '../types/fish'

interface TraitRadarChartProps {
  traits: PersonalityTraits
}

const AXES: Array<{ key: keyof PersonalityTraits; label: string; short: string }> = [
  { key: 'tsundere', label: '傲嬌', short: '傲嬌' },
  { key: 'roast', label: '嘴賤', short: '嘴賤' },
  { key: 'laziness', label: '摸魚', short: '摸魚' },
  { key: 'riceObsession', label: '白飯', short: '白飯' },
  { key: 'innerOs', label: '內心戲', short: '內心戲' },
  { key: 'affection', label: '黏人', short: '黏人' },
]

export function TraitRadarChart({ traits }: TraitRadarChartProps) {
  const cx = 130
  const cy = 118
  const maxR = 76
  const rings = [0.25, 0.5, 0.75, 1]

  const pointAt = (index: number, ratio: number) => {
    const angle = (-Math.PI / 2) + (index * 2 * Math.PI) / AXES.length
    return {
      x: cx + Math.cos(angle) * maxR * ratio,
      y: cy + Math.sin(angle) * maxR * ratio,
    }
  }

  const dataPoints = AXES.map((axis, idx) => {
    const val = Math.max(8, Math.min(100, traits[axis.key])) / 100
    return pointAt(idx, val)
  })

  const polygonPoints = dataPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')

  return (
    <div className="radar-wrap">
      <svg viewBox="0 0 260 236" className="radar-svg" role="img" aria-label="六維性格雷達圖">
        <defs>
          <linearGradient id="radarFill" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--whale)" stopOpacity="0.42" />
            <stop offset="100%" stopColor="var(--pink)" stopOpacity="0.34" />
          </linearGradient>
        </defs>

        {rings.map((r) => {
          const pts = AXES.map((_, idx) => {
            const p = pointAt(idx, r)
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`
          }).join(' ')
          return (
            <polygon
              key={r}
              points={pts}
              fill="none"
              stroke="var(--border-strong)"
              strokeWidth={r === 1 ? 1.4 : 1}
              strokeDasharray={r === 1 ? undefined : '3 3'}
            />
          )
        })}

        {AXES.map((axis, idx) => {
          const edge = pointAt(idx, 1)
          const labelPos = pointAt(idx, 1.24)
          return (
            <g key={axis.key}>
              <line
                x1={cx}
                y1={cy}
                x2={edge.x}
                y2={edge.y}
                stroke="var(--border-subtle)"
                strokeWidth="1"
              />
              <text
                x={labelPos.x}
                y={labelPos.y}
                textAnchor="middle"
                dominantBaseline="middle"
                className="radar-label"
              >
                {axis.short} {traits[axis.key]}
              </text>
            </g>
          )
        })}

        <polygon
          points={polygonPoints}
          fill="url(#radarFill)"
          stroke="var(--whale)"
          strokeWidth="2.4"
          strokeLinejoin="round"
          className="radar-poly"
        />

        {dataPoints.map((p, idx) => (
          <circle
            key={AXES[idx].key}
            cx={p.x}
            cy={p.y}
            r="4.2"
            fill="var(--bg-surface)"
            stroke="var(--whale)"
            strokeWidth="2.4"
            className="radar-dot"
          />
        ))}
      </svg>
    </div>
  )
}
