import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  resample, distToPolyline, bufferPolygon, pointInPolygon,
  polygonArea, bboxOf, blobPolygon
} from '../src/lib/geometry.js'
import { mulberry32, hashSeed, fingerprint, makeValueNoise2D, makeResistanceField } from '../src/lib/random.js'
import { generateScenario } from '../src/lib/demoData.js'
import { resistanceColor } from '../src/lib/constants.js'

test('同一种子生成完全相同的场景（可复现）', () => {
  const a = generateScenario('eco-corridor-2026')
  const b = generateScenario('eco-corridor-2026')
  assert.deepEqual(a, b)
  const c = generateScenario('another-seed')
  assert.notDeepEqual(a.corridor, c.corridor)
})

test('指纹对相同参数稳定、对不同参数敏感', () => {
  const s = generateScenario('seed-x')
  const f1 = fingerprint(s)
  const f2 = fingerprint(structuredClone(s))
  assert.equal(f1, f2)
  const s2 = structuredClone(s)
  s2.widths[0] = 40
  assert.notEqual(f1, fingerprint(s2))
})

test('PRNG 序列确定', () => {
  const r1 = mulberry32(12345)
  const r2 = mulberry32(12345)
  const seq1 = Array.from({ length: 20 }, r1)
  const seq2 = Array.from({ length: 20 }, r2)
  assert.deepEqual(seq1, seq2)
  assert.ok(seq1.every((v) => v >= 0 && v < 1))
  assert.equal(typeof hashSeed('abc'), 'number')
})

test('直线缓冲区面积 ≈ 长度 × 双侧宽度（平头端帽）', () => {
  const line = [{ x: 0, y: 0 }, { x: 300, y: 0 }]
  const ring = bufferPolygon(line, 30, 5)
  const area = Math.abs(polygonArea(ring))
  assert.ok(Math.abs(area - 300 * 60) / (300 * 60) < 0.02, `面积偏差过大: ${area}`)
  // 边界点应落在 ±30m
  assert.ok(ring.some((p) => Math.abs(p.y - 30) < 1))
  assert.ok(ring.some((p) => Math.abs(p.y + 30) < 1))
})

test('点在多边形内外判定', () => {
  const square = [
    { x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }
  ]
  assert.equal(pointInPolygon(50, 50, square), true)
  assert.equal(pointInPolygon(150, 50, square), false)
})

test('点到折线距离与最近点', () => {
  const line = [{ x: 0, y: 0 }, { x: 100, y: 0 }]
  const r = distToPolyline(50, 40, line)
  assert.equal(Math.round(r.dist), 40)
  assert.equal(r.seg, 0)
  const end = distToPolyline(-30, 0, line)
  assert.equal(Math.round(end.dist), 30)
})

test('重采样间距均匀且保留首尾', () => {
  const line = [{ x: 0, y: 0 }, { x: 100, y: 0 }]
  const pts = resample(line, 10)
  assert.equal(pts[0].x, 0)
  assert.equal(pts[pts.length - 1].x, 100)
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y)
    assert.ok(Math.abs(d - 10) < 1e-9)
  }
})

test('阻力场确定且输出在 0..1', () => {
  const f1 = makeResistanceField(777)
  const f2 = makeResistanceField(777)
  const f3 = makeResistanceField(888)
  let same = 0
  let diff = 0
  for (let x = 0; x < 500; x += 37) {
    for (let y = 0; y < 500; y += 41) {
      const a = f1(x, y, 1 / 170)
      const b = f2(x, y, 1 / 170)
      const c = f3(x, y, 1 / 170)
      assert.ok(a >= 0 && a <= 1)
      assert.equal(a, b)
      if (a !== c) diff++
      same++
    }
  }
  assert.ok(diff > same * 0.5, '不同种子应产生明显不同的阻力场')
})

test('值噪声平滑：相邻采样值连续', () => {
  const n = makeValueNoise2D(99)
  let maxJump = 0
  let prev = n(0, 0)
  for (let i = 1; i < 100; i++) {
    const v = n(i * 0.05, 0)
    maxJump = Math.max(maxJump, Math.abs(v - prev))
    prev = v
  }
  assert.ok(maxJump < 0.25, `噪声不够平滑: ${maxJump}`)
})

test('斑块多边形闭合且包围盒合理', () => {
  const rng = mulberry32(42)
  const ring = blobPolygon(200, 200, 80, 60, 12, rng)
  assert.equal(ring.length, 12)
  const bb = bboxOf([ring])
  assert.ok(bb.maxX - bb.minX < 220 && bb.maxY - bb.minY < 170)
})

test('阻力色带端点正确', () => {
  assert.match(resistanceColor(0), /rgb\(34,\s*139,\s*34\)/)
  assert.match(resistanceColor(1), /rgb\(180,\s*20,\s*20\)/)
})

test('场景包含全部要素且宽度默认 30/60/120', () => {
  const s = generateScenario('z')
  assert.deepEqual(s.widths, [30, 60, 120])
  assert.ok(s.boundary.length >= 10)
  assert.ok(s.corridor.length >= 5)
  assert.ok(s.roads.length >= 2)
  assert.ok(s.patches.length >= 4)
  assert.ok(s.stones.length >= 8)
  assert.deepEqual(s.clips, [])
})
