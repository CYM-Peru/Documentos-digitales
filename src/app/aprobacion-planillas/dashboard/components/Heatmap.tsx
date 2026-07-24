'use client'

import { useMemo, useState } from 'react'

interface HeatmapDay {
  date: string
  count: number
  monto: number
  weekday: number
}

export function Heatmap({ data, dark }: { data: HeatmapDay[]; dark: boolean }) {
  const [hover, setHover] = useState<{ x: number; y: number; day: HeatmapDay } | null>(null)

  const maxCount = useMemo(() => Math.max(1, ...data.map((d) => d.count)), [data])

  const intensity = (c: number): string => {
    if (c === 0) return dark ? 'rgba(30, 41, 59, 0.6)' : 'rgba(241, 245, 249, 1)'
    const t = Math.min(1, c / maxCount)
    if (dark) {
      const alpha = 0.25 + t * 0.75
      return `rgba(99, 102, 241, ${alpha})`
    }
    const alpha = 0.15 + t * 0.85
    return `rgba(99, 102, 241, ${alpha})`
  }

  const weeks: HeatmapDay[][] = useMemo(() => {
    if (data.length === 0) return []
    const result: HeatmapDay[][] = []
    let week: HeatmapDay[] = new Array(data[0].weekday).fill(null as any)
    for (const d of data) {
      week.push(d)
      if (week.length === 7) {
        result.push(week)
        week = []
      }
    }
    if (week.length > 0) {
      while (week.length < 7) week.push(null as any)
      result.push(week)
    }
    return result
  }, [data])

  const monthLabels = useMemo(() => {
    const labels: { idx: number; label: string }[] = []
    let lastMonth = -1
    weeks.forEach((w, i) => {
      const firstReal = w.find((d) => d)
      if (!firstReal) return
      const m = new Date(firstReal.date + 'T00:00:00').getMonth()
      if (m !== lastMonth) {
        labels.push({
          idx: i,
          label: new Date(firstReal.date + 'T00:00:00')
            .toLocaleDateString('es-PE', { month: 'short' })
            .replace('.', ''),
        })
        lastMonth = m
      }
    })
    return labels
  }, [weeks])

  const dayLabels = ['', 'L', '', 'M', '', 'V', '']

  const cellSize = 12
  const gap = 3
  const width = weeks.length * (cellSize + gap)
  const height = 7 * (cellSize + gap)

  const handleMove = (e: React.MouseEvent, day: HeatmapDay) => {
    const rect = (e.currentTarget as SVGRectElement).getBoundingClientRect()
    setHover({ x: rect.left + rect.width / 2, y: rect.top, day })
  }

  return (
    <div className="relative">
      <div className="flex">
        <div
          className={`flex flex-col justify-around pr-2 text-[10px] ${dark ? 'text-slate-500' : 'text-slate-400'}`}
          style={{ height: height + 16, paddingTop: 16 }}
        >
          {dayLabels.map((d, i) => (
            <span key={i} style={{ height: cellSize + gap }}>
              {d}
            </span>
          ))}
        </div>
        <div className="flex-1 overflow-x-auto">
          <svg width={width + 20} height={height + 20}>
            {monthLabels.map((m) => (
              <text key={m.idx} x={m.idx * (cellSize + gap)} y={10} fontSize="10" fill={dark ? '#94a3b8' : '#64748b'}>
                {m.label}
              </text>
            ))}
            {weeks.map((w, wi) =>
              w.map((day, di) => {
                if (!day) return null
                return (
                  <rect
                    key={`${wi}-${di}`}
                    x={wi * (cellSize + gap)}
                    y={16 + di * (cellSize + gap)}
                    width={cellSize}
                    height={cellSize}
                    rx={2}
                    fill={intensity(day.count)}
                    onMouseEnter={(e) => handleMove(e, day)}
                    onMouseLeave={() => setHover(null)}
                    className="cursor-pointer transition-opacity hover:opacity-80"
                  />
                )
              })
            )}
          </svg>
        </div>
      </div>
      <div
        className={`flex items-center gap-2 mt-3 text-[10px] justify-end ${dark ? 'text-slate-400' : 'text-slate-500'}`}
      >
        <span>Menos</span>
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <div
            key={t}
            className="rounded-sm"
            style={{ width: cellSize, height: cellSize, backgroundColor: intensity(t * maxCount) }}
          />
        ))}
        <span>Más</span>
      </div>

      {hover && (
        <div
          className={`fixed z-50 px-3 py-2 rounded-lg shadow-xl pointer-events-none text-xs ${dark ? 'bg-slate-900/95 text-slate-100 border border-slate-700' : 'bg-white/95 text-slate-800 border border-slate-200'} backdrop-blur-md`}
          style={{ left: hover.x, top: hover.y - 70, transform: 'translateX(-50%)' }}
        >
          <div className="font-semibold">
            {new Date(hover.day.date + 'T00:00:00').toLocaleDateString('es-PE', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}
          </div>
          <div className="opacity-70">
            {hover.day.count} planillas · S/ {hover.day.monto.toFixed(2)}
          </div>
        </div>
      )}
    </div>
  )
}
