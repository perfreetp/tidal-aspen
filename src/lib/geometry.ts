import type {
  BufferZone,
  Corridor,
  Disturbance,
  Pt,
  ResistanceGrid,
  SelectionStats,
} from '../types';
import {
  METERS_PER_UNIT,
  distanceToPolyline,
  polylineLength,
  resistanceAt,
  resample,
} from '../data/mockData';

/** 射线法判断点是否在多边形内 */
export function pointInPolygon(p: Pt, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > p.y !== yj > p.y &&
      p.x < ((xj - xi) * (p.y - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function polygonArea(poly: Pt[]): number {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    a += poly[j].x * poly[i].y - poly[i].x * poly[j].y;
  }
  return Math.abs(a) / 2;
}

/** 折线落在多边形内的长度（世界单位）：逐采样段裁剪 */
function polylineLengthInside(line: Pt[], poly: Pt[]): number {
  const dense = resample(line, 4);
  let len = 0;
  for (let i = 1; i < dense.length; i++) {
    const a = dense[i - 1];
    const b = dense[i];
    const inA = pointInPolygon(a, poly);
    const inB = pointInPolygon(b, poly);
    if (inA && inB) len += Math.hypot(b.x - a.x, b.y - a.y);
    else if (inA !== inB) len += Math.hypot(b.x - a.x, b.y - a.y) * 0.5;
  }
  return len;
}

/** 缓冲区与圈选多边形的重叠面积：带状面按中心线 × 带宽的栅格采样估算 */
function bufferAreaInside(zone: BufferZone, poly: Pt[]): number {
  const dense = resample(zone.center, 4);
  const crossStep = 4;
  let insideSamples = 0;
  let totalSamples = 0;
  for (const p of dense) {
    // 取该点前后方向构造法线
    totalSamples++;
    for (let off = -zone.halfWidth; off <= zone.halfWidth; off += crossStep) {
      totalSamples++;
      const sample: Pt = { x: p.x, y: p.y + off };
      if (pointInPolygon(sample, poly)) insideSamples++;
    }
  }
  // 每个采样代表 step × crossStep 的世界面积
  const worldArea = polygonArea(poly);
  if (totalSamples === 0) return 0;
  const fullBandArea = polylineLength(dense) * zone.halfWidth * 2;
  // 采样命中率 × 带状面积，并以圈选面积为上限
  return Math.min(worldArea, fullBandArea * (insideSamples / totalSamples));
}

/** 圈选区域综合统计 */
export function computeSelectionStats(
  poly: Pt[],
  corridors: Corridor[],
  buffers: BufferZone[],
  disturbances: Disturbance[],
  grid: ResistanceGrid,
): SelectionStats {
  const areaM2 = polygonArea(poly) * METERS_PER_UNIT * METERS_PER_UNIT;

  const corridorHits: SelectionStats['corridorHits'] = [];
  let corridorLengthM = 0;
  for (const c of corridors) {
    const lenU = polylineLengthInside(c.points, poly);
    if (lenU > 0.5) {
      const lenM = lenU * METERS_PER_UNIT;
      corridorLengthM += lenM;
      corridorHits.push({ name: c.name, lengthM: lenM });
    }
  }

  const bufferHits: SelectionStats['bufferHits'] = [];
  let bufferAreaM2 = 0;
  for (const z of buffers) {
    const aU2 = bufferAreaInside(z, poly);
    if (aU2 > 1) {
      const aM2 = aU2 * METERS_PER_UNIT * METERS_PER_UNIT;
      bufferAreaM2 += aM2;
      bufferHits.push({ corridorId: z.corridorId, areaM2: aM2 });
    }
  }

  const conflicts: SelectionStats['conflicts'] = [];
  for (const c of corridors) {
    for (const cf of c.conflicts) {
      const lenU = polylineLengthInside(cf.points, poly);
      if (lenU > 0.5) {
        const mid = cf.points[Math.floor(cf.points.length / 2)];
        conflicts.push({
          corridor: c.name,
          type: cf.type,
          target: cf.target,
          lengthM: lenU * METERS_PER_UNIT,
          anchor: mid,
        });
      }
    }
  }

  // 阻力均值：圈选多边形包围盒内规则采样
  const xs = poly.map((p) => p.x);
  const ys = poly.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  let sum = 0;
  let n = 0;
  for (let x = minX; x <= maxX; x += grid.cell) {
    for (let y = minY; y <= maxY; y += grid.cell) {
      const p = { x, y };
      if (pointInPolygon(p, poly)) {
        sum += resistanceAt(grid, p);
        n++;
      }
    }
  }

  const disturbanceHits: string[] = [];
  for (const d of disturbances) {
    if (d.line) {
      const dense = resample(d.line, 6);
      if (dense.some((p) => pointInPolygon(p, poly))) disturbanceHits.push(d.name);
    } else if (d.center) {
      if (pointInPolygon(d.center, poly)) disturbanceHits.push(d.name);
    }
  }

  return {
    areaM2,
    corridorLengthM,
    corridorHits,
    bufferAreaM2,
    bufferHits,
    conflicts,
    resistanceAvg: n ? sum / n : 0,
    disturbanceHits,
  };
}

/** 供蒙版提示使用：居民点是否与某缓冲区重叠 */
export function nearestDistance(p: Pt, line: Pt[]): number {
  return distanceToPolyline(p, line);
}
