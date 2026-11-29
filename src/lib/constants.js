// 全局常量：缓冲级、配色（逐级套色 / 阻力色带 / 叠压高亮 / 越界标红）

export const LEVELS = [
  { key: 1, name: '一级缓冲', width: 30, color: '#2e7d32', fill: '#66bb6a' },
  { key: 2, name: '二级缓冲', width: 60, color: '#1565c0', fill: '#42a5f5' },
  { key: 3, name: '三级缓冲', width: 120, color: '#6a1b9a', fill: '#ab47bc' }
]

export const MIN_WIDTH = 10
export const MAX_WIDTH = 200
export const SAMPLE_STEP = 6 // 缓冲区采样步长（米），越小越平滑、计算越重

export const COLORS = {
  background: '#f4f6f2',
  corridor: '#1b5e20',
  corridorHandle: '#ff6f00',
  boundary: '#5d4037',
  boundaryFill: '#c8a87c',
  road: '#455a64',
  patch: '#00897b',
  patchFill: '#80cbc4',
  overlap: '#ffd600', // 叠压高亮
  outside: '#d50000', // 越界标红
  cut: '#ff3d00',
  stone: '#0277bd',
  stoneInside: '#2e7d32',
  resistanceStroke: 'rgba(255,255,255,0.55)'
}

/** 阻力 0..1 -> 绿-黄-红分段色（功能点 4） */
export function resistanceColor(v) {
  const stops = [
    [0.0, [34, 139, 34]],
    [0.35, [170, 200, 60]],
    [0.6, [245, 180, 40]],
    [0.8, [230, 100, 30]],
    [1.0, [180, 20, 20]]
  ]
  let lo = stops[0]
  let hi = stops[stops.length - 1]
  for (let i = 0; i < stops.length - 1; i++) {
    if (v >= stops[i][0] && v <= stops[i + 1][0]) {
      lo = stops[i]
      hi = stops[i + 1]
      break
    }
  }
  const t = hi[0] === lo[0] ? 0 : (v - lo[0]) / (hi[0] - lo[0])
  const c = lo[1].map((b, i) => Math.round(b + (hi[1][i] - b) * t))
  return `rgb(${c[0]},${c[1]},${c[2]})`
}

export function resistanceLabel(v) {
  if (v < 0.2) return '低阻力'
  if (v < 0.4) return '较低阻力'
  if (v < 0.6) return '中阻力'
  if (v < 0.8) return '较高阻力'
  return '高阻力'
}
