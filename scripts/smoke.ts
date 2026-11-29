/**
 * 冒烟测试：不依赖浏览器，验证数据、几何统计与历史/视角状态机。
 * 用 esbuild 打包后在 Node 运行：
 *   npx esbuild scripts/smoke.ts --bundle --platform=node --format=esm --outfile=scripts/.smoke.mjs && node scripts/.smoke.mjs
 */
import assert from 'node:assert/strict';
import { sampleData } from '../src/data/sampleData';
import { WORLD_W, WORLD_H } from '../src/data/mockData';
import { computeSelectionStats, pointInPolygon } from '../src/lib/geometry';
import {
  addEraseStroke,
  applyViewpoint,
  canRedo,
  canUndo,
  commitOpacity,
  initHistory,
  redo,
  saveViewpoint,
  setLayerOpacityLive,
  setTool,
  store,
  undo,
} from '../src/store/reviewStore';

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

/* ---------------- 数据生成 ---------------- */

check('阻力面网格完整且值域 0..1', () => {
  const { grid } = sampleData;
  assert.equal(grid.values.length, grid.cols * grid.rows);
  let min = 1;
  let max = 0;
  for (const v of grid.values) {
    assert.ok(v >= 0 && v <= 1);
    min = Math.min(min, v);
    max = Math.max(max, v);
  }
  assert.ok(max > 0.6, '应存在高阻力核');
  assert.ok(min < 0.3);
});

check('三条廊道且检出冲突段', () => {
  assert.equal(sampleData.corridors.length, 3);
  const total = sampleData.corridors.reduce((n, c) => n + c.conflicts.length, 0);
  assert.ok(total > 0, '至少应有一条冲突段');
  const high = sampleData.corridors.some((c) =>
    c.conflicts.some((cf) => cf.type === 'high-resistance'),
  );
  assert.ok(high, '应包含高阻力冲突段');
});

check('缓冲区与居民点存在重叠（有内容可擦除）', () => {
  const overlaps = sampleData.buffers.flatMap((b) => b.settlementOverlaps);
  assert.ok(overlaps.length > 0);
});

/* ---------------- 几何统计 ---------------- */

const wholeWorld = [
  { x: 0, y: 0 },
  { x: WORLD_W, y: 0 },
  { x: WORLD_W, y: WORLD_H },
  { x: 0, y: WORLD_H },
];

check('pointInPolygon 基本判定', () => {
  assert.equal(pointInPolygon({ x: 10, y: 10 }, wholeWorld), true);
  assert.equal(pointInPolygon({ x: -5, y: 10 }, wholeWorld), false);
});

check('全图圈选统计：廊道长度/缓冲区面积/冲突均为正', () => {
  const stats = computeSelectionStats(
    wholeWorld,
    sampleData.corridors,
    sampleData.buffers,
    sampleData.disturbances,
    sampleData.grid,
  );
  const expectedLen = sampleData.corridors.reduce((s, c) => s + c.lengthM, 0);
  assert.ok(Math.abs(stats.corridorLengthM - expectedLen) / expectedLen < 0.05);
  assert.ok(stats.bufferAreaM2 > 0);
  assert.ok(stats.conflicts.length > 0);
  assert.ok(stats.resistanceAvg > 0 && stats.resistanceAvg <= 1);
  assert.ok(stats.areaM2 > 0);
});

check('圈选空白区域统计应为零', () => {
  const corner = [
    { x: 5, y: 5 },
    { x: 40, y: 5 },
    { x: 40, y: 40 },
    { x: 5, y: 40 },
  ];
  const stats = computeSelectionStats(
    corner,
    sampleData.corridors,
    sampleData.buffers,
    sampleData.disturbances,
    sampleData.grid,
  );
  assert.equal(stats.corridorLengthM, 0);
  assert.equal(stats.conflicts.length, 0);
});

/* ---------------- 历史：按笔划 / 按一次透明度操作回退 ---------------- */

initHistory();
check('初始历史基线', () => {
  assert.equal(canUndo(), false);
  assert.equal(canRedo(), false);
  assert.equal(store.historyIndex, 0);
});

const before = store.layers.corridor.opacity;
setLayerOpacityLive('corridor', 0.2);
setLayerOpacityLive('corridor', 0.33);
commitOpacity('corridor');
check('一次滑杆操作只产生一步历史，撤销还原透明度', () => {
  assert.equal(store.historyIndex, 1);
  assert.equal(store.layers.corridor.opacity, 0.33);
  undo();
  assert.equal(store.historyIndex, 0);
  assert.equal(store.layers.corridor.opacity, before);
  redo();
  assert.equal(store.layers.corridor.opacity, 0.33);
});

check('擦一笔算一步，撤销后蒙版笔划截断还原', () => {
  undo(); // 回到基线（index 0）
  const n0 = store.strokes.length;
  addEraseStroke({ id: 1, points: [{ x: 1, y: 1 }, { x: 2, y: 2 }], radius: 10 });
  addEraseStroke({ id: 2, points: [{ x: 3, y: 3 }], radius: 10 });
  assert.equal(store.strokes.length, n0 + 2);
  undo(); // 撤销第 2 笔
  assert.equal(store.strokes.length, n0 + 1);
  undo(); // 撤销第 1 笔
  assert.equal(store.strokes.length, n0);
  redo(); // 重做第 1 笔
  assert.equal(store.strokes.length, n0 + 1);
});

check('新操作截断 redo 尾', () => {
  setTool('erase');
  addEraseStroke({ id: 99, points: [{ x: 9, y: 9 }], radius: 8 });
  assert.equal(canRedo(), false);
});

/* ---------------- 视角 ---------------- */

check('视角保存与一键切换（含图层配置与视口）', () => {
  setLayerOpacityLive('buffer', 0.12);
  const id = saveViewpoint('测试视角', { scale: 2.5, x: 10, y: 20, rotationDeg: 30 });
  setLayerOpacityLive('buffer', 0.9);
  const vp = applyViewpoint(id);
  assert.ok(vp);
  assert.equal(store.layers.buffer.opacity, 0.12);
  assert.equal(store.activeViewpointId, id);
  assert.equal(vp!.viewport.scale, 2.5);
  assert.equal(vp!.viewport.rotationDeg, 30);
});

console.log(`\n全部 ${passed} 项冒烟测试通过`);
