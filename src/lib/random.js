// 确定性伪随机与值噪声 —— 同一组种子/参数必然产生同一套结果（功能点 7）

/** mulberry32 确定性 PRNG */
export function mulberry32(seed) {
  let a = seed >>> 0
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 字符串种子 -> 32bit 整数（cyrb53 精简版） */
export function hashSeed(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** 可复现的场景指纹（用于导出/复现核对） */
export function fingerprint(scenario) {
  const json = JSON.stringify({
    seed: scenario.seed,
    corridor: scenario.corridor,
    widths: scenario.widths,
    resistance: scenario.resistance,
    boundary: scenario.boundary
  })
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < json.length; i++) {
    const ch = json.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 597399067)
  }
  h1 ^= h1 >>> 16
  h2 ^= h2 >>> 13
  h1 = Math.imul(h1, 2246822507)
  h2 = Math.imul(h2, 3266489909)
  h1 ^= h1 >>> 16
  h2 ^= h2 >>> 16
  return (h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0')).toUpperCase()
}

/** 二维值噪声（平滑插值，周期化网格），输出 0..1 */
export function makeValueNoise2D(seed) {
  const rng = mulberry32(seed ^ 0x9e3779b9)
  const SIZE = 256
  const grid = new Float32Array(SIZE * SIZE)
  for (let i = 0; i < grid.length; i++) grid[i] = rng()
  const at = (ix, iy) => grid[((iy & 255) << 8) + (ix & 255)]
  const fade = (t) => t * t * (3 - 2 * t)
  return function noise(x, y) {
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const fx = fade(x - x0)
    const fy = fade(y - y0)
    const v00 = at(x0, y0)
    const v10 = at(x0 + 1, y0)
    const v01 = at(x0, y0 + 1)
    const v11 = at(x0 + 1, y0 + 1)
    const top = v00 + (v10 - v00) * fx
    const bot = v01 + (v11 - v01) * fx
    return top + (bot - top) * fy
  }
}

/** 阻力值采样：多层分形噪声叠加 + 归一化，同一 seed 完全一致 */
export function makeResistanceField(seed) {
  const n1 = makeValueNoise2D(seed)
  const n2 = makeValueNoise2D(seed ^ 0x12345)
  const n3 = makeValueNoise2D(seed ^ 0x6789a)
  return function field(x, y, scale, octaves = true) {
    const s = scale || 1 / 180
    let v = n1(x * s, y * s) * 0.6
    if (octaves) {
      v += n2(x * s * 2.3, y * s * 2.3) * 0.3
      v += n3(x * s * 4.7, y * s * 4.7) * 0.1
    }
    return Math.min(1, Math.max(0, v))
  }
}
