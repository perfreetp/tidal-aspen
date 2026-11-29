// 确定性样例场景生成：同一 seed 生成完全相同的廊道、边界、斑块、道路、踏脚石与阻力参数
import { mulberry32, hashSeed } from './random.js'
import { blobPolygon, bboxOf } from './geometry.js'

export const STUDY_BBOX = { minX: 0, minY: 0, maxX: 1000, maxY: 720 }

export function generateScenario(seedInput) {
  const seed = typeof seedInput === 'number' ? seedInput >>> 0 : hashSeed(String(seedInput))
  const rng = mulberry32(seed)
  const range = (lo, hi) => lo + rng() * (hi - lo)
  const pick = (arr) => arr[Math.floor(rng() * arr.length)]

  // 1) 保护地边界（大不规则多边形，留出走廊会越界的空间）
  const boundary = blobPolygon(500, 360, 430, 300, 16, rng, 0.14)

  // 2) 廊道中线：从左到右的 S 形折线，故意穿过边界一次（制造越界段）
  const corridor = []
  const cy0 = 330
  const n = 7
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1)
    const x = 70 + t * 860
    const y = cy0 + Math.sin(t * Math.PI * 1.6) * 150 + range(-14, 14)
    corridor.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 })
  }

  // 3) 道路：两条与廊道相交的折线
  const roads = []
  for (let r = 0; r < 2; r++) {
    const xBase = r === 0 ? 340 : 680
    const slope = range(-0.9, 0.9)
    const pts = []
    for (let i = 0; i < 5; i++) {
      const t = i / 4
      pts.push({
        x: Math.round((xBase + (t - 0.5) * 120) * 10) / 10,
        y: Math.round((60 + t * 600 + slope * (t - 0.5) * 200) * 10) / 10
      })
    }
    roads.push({ id: `road-${r + 1}`, name: `道路 ${r + 1}`, width: 12, points: pts })
  }

  // 4) 斑块：源/汇栖息地，部分与缓冲带叠压
  const patches = []
  const patchCount = 6
  for (let i = 0; i < patchCount; i++) {
    const cx = range(120, 880)
    const cy = range(110, 620)
    const rx = range(45, 95)
    const ry = range(35, 80)
    const ring = blobPolygon(cx, cy, rx, ry, 12, rng)
    patches.push({
      id: `patch-${i + 1}`,
      name: `栖息地斑块 ${i + 1}`,
      kind: pick(['源斑块', '汇斑块', '核心斑块']),
      ring
    })
  }

  // 5) 踏脚石节点：散布在廊道两侧，到中线距离覆盖 0~180m（功能点 6）
  const stones = []
  for (let i = 0; i < 10; i++) {
    const x = range(90, 910)
    const y = range(90, 640)
    stones.push({
      id: `stone-${i + 1}`,
      name: `踏脚石 ${i + 1}`,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      radius: Math.round(range(14, 26))
    })
  }

  const bbox = bboxOf([boundary, ...patches.map((p) => p.ring), corridor])

  return {
    seed,
    bbox: {
      minX: Math.min(STUDY_BBOX.minX, bbox.minX - 40),
      minY: Math.min(STUDY_BBOX.minY, bbox.minY - 40),
      maxX: Math.max(STUDY_BBOX.maxX, bbox.maxX + 40),
      maxY: Math.max(STUDY_BBOX.maxY, bbox.maxY + 40)
    },
    boundary,
    corridor,
    roads,
    patches,
    stones,
    widths: [30, 60, 120],
    resistance: { cellSize: 25, noiseScale: 1 / 170, base: 0.15 },
    clips: [] // 手裁记录：{id, at, poly:[{x,y}]} —— 改中线后保留（功能点 5）
  }
}
