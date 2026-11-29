import type {
  BufferZone,
  Corridor,
  ConflictSegment,
  Disturbance,
  Pt,
  ResistanceGrid,
  Settlement,
} from '../types';

/** 世界尺寸（逻辑单位，1 单位 = 10 m） */
export const WORLD_W = 1000;
export const WORLD_H = 760;
export const METERS_PER_UNIT = 10;

/** 确定性随机数（mulberry32），保证每次载入的评审数据一致 */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = mulberry32(20261130);

function dist(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function polylineLength(points: Pt[]): number {
  let sum = 0;
  for (let i = 1; i < points.length; i++) sum += dist(points[i - 1], points[i]);
  return sum;
}

/** 沿折线按固定步长重采样，便于冲突检测与长度统计 */
export function resample(points: Pt[], step = 6): Pt[] {
  if (points.length < 2) return points.slice();
  const out: Pt[] = [points[0]];
  let carry = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const seg = dist(a, b);
    if (seg === 0) continue;
    const ux = (b.x - a.x) / seg;
    const uy = (b.y - a.y) / seg;
    let d = step - carry;
    while (d <= seg) {
      out.push({ x: a.x + ux * d, y: a.y + uy * d });
      d += step;
    }
    carry = seg - (d - step);
  }
  const last = points[points.length - 1];
  const tail = out[out.length - 1];
  if (dist(tail, last) > 0.5) out.push(last);
  return out;
}

/** 生成一条平滑蛇形廊道折线 */
function makeCorridorPoints(start: Pt, end: Pt, wobble: number, knots: number): Pt[] {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy);
  const nx = -dy / len;
  const ny = dx / len;
  const raw: Pt[] = [];
  for (let i = 0; i <= knots; i++) {
    const t = i / knots;
    const off = (rand() - 0.5) * 2 * wobble * Math.sin(t * Math.PI);
    raw.push({
      x: start.x + dx * t + nx * off,
      y: start.y + dy * t + ny * off,
    });
  }
  return resample(raw, 8);
}

/** 阻力面：多个高斯高阻力核（城镇/工矿方向）+ 基底噪声 */
export function buildResistance(): ResistanceGrid {
  const cols = 100;
  const rows = 76;
  const cell = WORLD_W / cols; // 10 单位/格
  const kernels = [
    { x: 720, y: 180, sx: 150, sy: 120, w: 1 },
    { x: 300, y: 600, sx: 180, sy: 140, w: 0.85 },
    { x: 560, y: 420, sx: 120, sy: 110, w: 0.7 },
    { x: 150, y: 200, sx: 110, sy: 90, w: 0.5 },
  ];
  const values = new Float32Array(cols * rows);
  let min = 1;
  let max = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * cell;
      const y = (r + 0.5) * cell;
      let v = 0.08 + rand() * 0.1;
      for (const k of kernels) {
        const gx = (x - k.x) / k.sx;
        const gy = (y - k.y) / k.sy;
        v += k.w * Math.exp(-0.5 * (gx * gx + gy * gy));
      }
      v = Math.min(1, v);
      values[r * cols + c] = v;
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  return { cols, rows, cell, originX: 0, originY: 0, min, max, values };
}

export function resistanceAt(grid: ResistanceGrid, p: Pt): number {
  const c = Math.floor((p.x - grid.originX) / grid.cell);
  const r = Math.floor((p.y - grid.originY) / grid.cell);
  if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) return 0;
  return grid.values[r * grid.cols + c];
}

/** 人类干扰要素：公路（折线）、矿区/农田/居民点（圆斑） */
export function buildDisturbances(): Disturbance[] {
  const list: Disturbance[] = [];
  // 两条斜穿公路
  list.push({
    id: 'd-road-1',
    name: 'S201 省道',
    kind: 'road',
    line: resample(
      [
        { x: 40, y: 520 },
        { x: 260, y: 470 },
        { x: 480, y: 500 },
        { x: 760, y: 430 },
        { x: 980, y: 460 },
      ],
      10,
    ),
  });
  list.push({
    id: 'd-road-2',
    name: '矿区专用道',
    kind: 'road',
    line: resample(
      [
        { x: 620, y: 40 },
        { x: 660, y: 220 },
        { x: 700, y: 380 },
      ],
      10,
    ),
  });
  const spots: Array<[string, string, Pt, number]> = [
    ['d-mine-1', '北岭矿区', { x: 730, y: 170 }, 46],
    ['d-mine-2', '青石矿点', { x: 560, y: 430 }, 34],
    ['d-farm-1', '河西农田带', { x: 280, y: 610 }, 58],
    ['d-farm-2', '东坝农田', { x: 850, y: 620 }, 42],
    ['d-set-1', '旧庄居民点', { x: 430, y: 300 }, 30],
  ];
  for (const [id, name, center, radius] of spots) {
    list.push({
      id,
      name,
      kind: id.startsWith('d-mine') ? 'mine' : id.startsWith('d-farm') ? 'farm' : 'settlement',
      center,
      radius,
    });
  }
  return list;
}

/** 居民点（擦除参照，含一个农田带内的自然村） */
export function buildSettlements(): Settlement[] {
  return [
    { id: 's-1', name: '旧庄', center: { x: 430, y: 300 }, radius: 34 },
    { id: 's-2', name: '河西村', center: { x: 250, y: 585 }, radius: 28 },
    { id: 's-3', name: '东坝村', center: { x: 835, y: 605 }, radius: 26 },
  ];
}

function pointToSegment(p: Pt, a: Pt, b: Pt): { d: number; q: Pt } {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const l2 = vx * vx + vy * vy;
  let t = l2 === 0 ? 0 : ((p.x - a.x) * vx + (p.y - a.y) * vy) / l2;
  t = Math.max(0, Math.min(1, t));
  const q = { x: a.x + vx * t, y: a.y + vy * t };
  return { d: dist(p, q), q };
}

function pointToPolyline(p: Pt, line: Pt[]): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    best = Math.min(best, pointToSegment(p, line[i - 1], line[i]).d);
  }
  return best;
}

/** 检测廊道上的高阻力段与干扰冲突段，输出连续分段 */
function detectConflicts(
  corridorId: string,
  dense: Pt[],
  grid: ResistanceGrid,
  disturbances: Disturbance[],
): ConflictSegment[] {
  const out: ConflictSegment[] = [];
  const flags: Array<'high-resistance' | 'disturbance' | null> = dense.map((p) => {
    if (resistanceAt(grid, p) >= 0.62) return 'high-resistance';
    for (const d of disturbances) {
      if (d.line) {
        if (pointToPolyline(p, d.line) <= 14) return 'disturbance';
      } else if (d.center && d.radius != null) {
        if (dist(p, d.center) <= d.radius + 6) return 'disturbance';
      }
    }
    return null;
  });

  let i = 0;
  let seq = 0;
  while (i < flags.length) {
    if (!flags[i]) {
      i++;
      continue;
    }
    const type = flags[i]!;
    const target =
      type === 'high-resistance'
        ? '高阻力区'
        : disturbances.find((d) => {
            const p = dense[i];
            if (d.line) return pointToPolyline(p, d.line) <= 14;
            return d.center && d.radius != null && dist(p, d.center) <= d.radius + 6;
          })?.name ?? '干扰要素';
    const start = i;
    while (i < flags.length && flags[i] === type) i++;
    const pts = dense.slice(start, i + 1).filter(Boolean);
    if (pts.length >= 2) {
      seq++;
      out.push({
        id: `${corridorId}-cf-${seq}`,
        type,
        points: pts,
        lengthM: polylineLength(pts) * METERS_PER_UNIT,
        target,
      });
    }
  }
  return out;
}

/** 两条主廊道 + 一条备选廊道 */
export function buildCorridors(grid: ResistanceGrid, disturbances: Disturbance[]): Corridor[] {
  const defs: Array<[string, string, Pt, Pt, number]> = [
    ['c-1', '主廊道 A（西—东）', { x: 60, y: 140 }, { x: 940, y: 260 }, 90],
    ['c-2', '主廊道 B（北—南）', { x: 500, y: 60 }, { x: 460, y: 700 }, 70],
    ['c-3', '备选廊道 C', { x: 120, y: 700 }, { x: 900, y: 120 }, 60],
  ];
  return defs.map(([id, name, start, end, wobble]) => {
    const points = makeCorridorPoints(start, end, wobble, 12);
    const dense = resample(points, 5);
    return {
      id,
      name,
      points,
      lengthM: polylineLength(points) * METERS_PER_UNIT,
      conflicts: detectConflicts(id, dense, grid, disturbances),
    };
  });
}

/** 廊道缓冲区：半宽 35 单位（350 m），面积按中心线长度 × 带宽估算 */
export function buildBuffers(corridors: Corridor[], settlements: Settlement[]): BufferZone[] {
  const halfWidth = 35;
  return corridors.map((c) => {
    const centerLen = polylineLength(c.points);
    const overlaps: BufferZone['settlementOverlaps'] = [];
    for (const s of settlements) {
      const d = pointToPolyline(s.center, c.points);
      if (d <= halfWidth + s.radius) {
        overlaps.push({
          center: s.center,
          radius: s.radius + 4,
          settlementName: s.name,
        });
      }
    }
    return {
      corridorId: c.id,
      center: c.points,
      halfWidth,
      // 带状面积 ≈ 中心线长度 × 带宽（两端封口忽略，评审场景足够）
      areaM2: centerLen * (halfWidth * 2) * METERS_PER_UNIT * METERS_PER_UNIT,
      settlementOverlaps: overlaps,
    };
  });
}

/** 点到折线距离（导出给统计模块复用） */
export function distanceToPolyline(p: Pt, line: Pt[]): number {
  return pointToPolyline(p, line);
}

export { polylineLength };
