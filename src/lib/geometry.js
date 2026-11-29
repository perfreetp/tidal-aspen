// 纯几何算法（不依赖 Paper，全部可由输入数据确定性复现）

/** 折线按固定步长重采样，返回 {x,y} 点列（含首尾） */
export function resample(points, step) {
  if (points.length < 2) return points.map((p) => ({ ...p }))
  const out = [{ ...points[0] }]
  let carry = 0
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const segLen = Math.hypot(dx, dy)
    if (segLen === 0) continue
    const ux = dx / segLen
    const uy = dy / segLen
    let d = step - carry
    while (d <= segLen) {
      out.push({ x: a.x + ux * d, y: a.y + uy * d })
      d += step
    }
    carry = segLen - (d - step)
  }
  const last = points[points.length - 1]
  const tail = out[out.length - 1]
  if (Math.hypot(last.x - tail.x, last.y - tail.y) > 1e-6) out.push({ ...last })
  return out
}

/** 点到线段距离及投影参数 t（0..1） */
function pointSegDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2
  t = Math.max(0, Math.min(1, t))
  const cx = ax + t * dx
  const cy = ay + t * dy
  return { dist: Math.hypot(px - cx, py - cy), t, cx, cy }
}

/** 点到折线距离（米），并返回最近点 */
export function distToPolyline(px, py, points) {
  let best = { dist: Infinity, cx: points[0].x, cy: points[0].y, seg: 0 }
  for (let i = 0; i < points.length - 1; i++) {
    const r = pointSegDist(px, py, points[i].x, points[i].y, points[i + 1].x, points[i + 1].y)
    if (r.dist < best.dist) best = { ...r, seg: i }
  }
  return best
}

/** 沿折线按距离构造双侧偏移包络多边形（平头端帽），半径 width（米） */
export function bufferPolygon(points, width, step) {
  const samples = resample(points, step)
  if (samples.length < 2) return samples.map((p) => ({ ...p }))
  const left = []
  const right = []
  for (let i = 0; i < samples.length; i++) {
    let tx, ty
    if (i === 0) {
      tx = samples[1].x - samples[0].x
      ty = samples[1].y - samples[0].y
    } else if (i === samples.length - 1) {
      tx = samples[i].x - samples[i - 1].x
      ty = samples[i].y - samples[i - 1].y
    } else {
      tx = samples[i + 1].x - samples[i - 1].x
      ty = samples[i + 1].y - samples[i - 1].y
    }
    const l = Math.hypot(tx, ty) || 1
    const nx = -ty / l
    const ny = tx / l
    left.push({ x: samples[i].x + nx * width, y: samples[i].y + ny * width })
    right.push({ x: samples[i].x - nx * width, y: samples[i].y - ny * width })
  }
  return left.concat(right.reverse())
}

/** 射线法判断点是否在多边形内 */
export function pointInPolygon(px, py, ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x
    const yi = ring[i].y
    const xj = ring[j].x
    const yj = ring[j].y
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi || 1e-12) + xi
    if (intersect) inside = !inside
  }
  return inside
}

/** 多边形面积（有符号，平方米） */
export function polygonArea(ring) {
  let a = 0
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += ring[j].x * ring[i].y - ring[i].x * ring[j].y
  }
  return a / 2
}

/** 多边形包围盒 */
export function bboxOf(rings) {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  for (const r of rings) {
    for (const p of r) {
      b.minX = Math.min(b.minX, p.x)
      b.minY = Math.min(b.minY, p.y)
      b.maxX = Math.max(b.maxX, p.x)
      b.maxY = Math.max(b.maxY, p.y)
    }
  }
  return b
}

/** 生成不规则斑块多边形（确定性：rng 调用顺序固定） */
export function blobPolygon(cx, cy, rx, ry, n, rng, jitter = 0.32) {
  const pts = []
  const phase = rng() * Math.PI * 2
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2
    const k = 1 + (rng() - 0.5) * 2 * jitter + 0.12 * Math.sin(a * 3 + phase)
    pts.push({ x: cx + Math.cos(a) * rx * k, y: cy + Math.sin(a) * ry * k })
  }
  return pts
}
