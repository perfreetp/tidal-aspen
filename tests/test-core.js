/* Node 验证:node tests/test-core.js(在仓库根运行) */
const C = require('../core.js');
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS', name); }
  else { fail++; console.log('  FAIL', name, extra !== undefined ? JSON.stringify(extra) : ''); }
}
function approx(a, b, eps) { return Math.abs(a - b) <= eps; }

console.log('== 1. 影长 = h / tan(高度角) ==');
{
  const st = C.defaultState();
  // 春分、赤道、正午:高度角 90°,影长 ≈ 0
  let sp = C.solarPosition(0, 80, 720);
  ok('赤道正午高度角≈90°', approx(sp.alt / C.DEG, 90, 0.2), sp.alt / C.DEG);
  ok('赤道正午影长系数≈0', approx(sp.shadowLenPerMeter, 0, 0.01), sp.shadowLenPerMeter);

  // 高度角 45° 时影长 = 杆高
  // 取北纬 45°,春分正午高度角 = 45°
  sp = C.solarPosition(45, 80, 720);
  ok('北纬45°春分正午高度角≈45°', approx(sp.alt / C.DEG, 45, 0.2), sp.alt / C.DEG);
  ok('45°时每米影长=1米', approx(sp.shadowLenPerMeter, 1, 0.005), sp.shadowLenPerMeter);
  const sh = C.buildShadows(st, sp);
  ok('旗杆10m正午影长≈10m', approx(Math.hypot(sh.pole.to.x - sh.pole.from.x, sh.pole.to.y - sh.pole.from.y), 10, 0.05));

  // 30° 高度角 → 影长 h/tan30 = h·√3
  sp = C.solarPosition(60, 80, 720);
  ok('北纬60°春分正午高度角≈30°', approx(sp.alt / C.DEG, 30, 0.2), sp.alt / C.DEG);
  ok('30°时每米影长≈√3', approx(sp.shadowLenPerMeter, Math.sqrt(3), 0.01), sp.shadowLenPerMeter);
}

console.log('== 2. 太阳方位与阴影反向 ==');
{
  const st = C.defaultState();
  // 春分 北纬30°
  let morning = C.solarPosition(30, 80, 600); // 10:00
  let noon = C.solarPosition(30, 80, 720);
  let evening = C.solarPosition(30, 80, 840); // 14:00
  ok('上午太阳在东南(az 90..180)', morning.az / C.DEG > 90 && morning.az / C.DEG < 180, morning.az / C.DEG);
  ok('正午太阳在正南≈180', approx(noon.az / C.DEG, 180, 0.5), noon.az / C.DEG);
  ok('下午太阳在西南(180..270)', evening.az / C.DEG > 180 && evening.az / C.DEG < 270, evening.az / C.DEG);
  ok('阴影方位与太阳相反(差180°)', approx(C.mod(noon.shadowAz - noon.az + 2 * Math.PI, 2 * Math.PI), Math.PI, 1e-9));
  let shM = C.buildShadows(st, morning), shE = C.buildShadows(st, evening);
  // 北半球太阳全年在南侧天空,阴影永远带北向分量;上午偏西、下午偏东
  ok('上午树冠阴影偏北', shM.disks[0].oy > 0, shM.disks[0]);
  ok('下午树冠阴影仍偏北(北半球)', shE.disks[0].oy > 0, shE.disks[0]);
  ok('上午阴影偏西(x<0)', shM.disks[0].ox < 0);
  ok('下午阴影偏东(x>0)', shE.disks[0].ox > 0);
}

console.log('== 3. 日出日落对称性 ==');
{
  const rs = C.sunriseSet(30, 80);
  ok('春分日出≈06:00', approx(rs.sunrise, 360, 5), rs.sunrise);
  ok('春分日落≈18:00', approx(rs.sunset, 1080, 5), rs.sunset);
  const rs2 = C.sunriseSet(40, 172); // 夏至
  ok('夏至北纬40°日出早于5:00', rs2.sunrise < 300, rs2.sunrise);
  ok('夏至昼长>14h', (rs2.sunset - rs2.sunrise) > 840);
  const polar = C.sunriseSet(80, 355); // 极地冬季
  ok('高纬冬至极夜', polar.polar === 'night', polar);
}

console.log('== 4. 树冠遮挡:点在投影圆内即被遮 ==');
{
  const st = C.defaultState();
  const sp = C.solarPosition(30, 172, 720); // 夏至正午
  const sh = C.buildShadows(st, sp);
  // 树下测点(圆心位置):正午阴影圆心 = 树心 + 朝北偏移;树心本身在圆盘内吗?
  // 圆盘半径 4.2,正午阴影朝北偏移 k*z;验证 classify 与几何一致
  const underTree = { x: st.trees[0].x, y: st.trees[0].y };
  const inside = sh.disks.some(d => C.pointInCircle(underTree, d));
  ok('classify 与圆包含判定一致',
    (C.classifyPoint(underTree, sh) === 'tree') === inside);
}

console.log('== 5. 临界稳定性:阴影边界扫描不抖动、可复现 ==');
{
  const st = C.defaultState();
  const sp = C.solarPosition(30, 172, 660);
  const sh = C.buildShadows(st, sp);

  // (a) 旗杆阴影:取杆影中点,沿垂直于影线的方向扫描
  const pa = sh.pole.from, pb = sh.pole.to;
  const sdx = pb.x - pa.x, sdy = pb.y - pa.y;
  const slen = Math.hypot(sdx, sdy);
  const nx = -sdy / slen, ny = sdx / slen;
  const mid = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
  let poleCross = 0, last = null;
  for (let d = -1; d <= 1.0001; d += 0.005) {
    const s = C.classifyPoint({ x: mid.x + nx * d, y: mid.y + ny * d }, sh);
    if (last !== null && (s === 'pole') !== (last === 'pole')) poleCross++;
    last = s;
  }
  // 杆影是有限线段:从一侧远处扫到另一侧,进入+离开各一次,共 2 次穿越
  ok('杆影法向进/出各穿越一次(共2次)', poleCross === 2, { poleCross });
  // 2cm 容差:距影线 1cm 判 pole,5cm 判 lit
  ok('距杆影1cm判为遮挡', C.classifyPoint({ x: mid.x + nx * 0.01, y: mid.y + ny * 0.01 }, sh) === 'pole');
  ok('距杆影5cm判为见光', C.classifyPoint({ x: mid.x + nx * 0.05, y: mid.y + ny * 0.05 }, sh) !== 'pole');

  // (b) 箱体多边形:找一条边,判定其法向哪一侧为内部,再从内外两侧扫描
  const a = sh.boxPoly[0], b = sh.boxPoly[1];
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  let ux = -dy / len, uy = dx / len;
  const em = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const insideSign = C.pointInPoly({ x: st.box.x, y: st.box.y }, sh.boxPoly);
  // 取法向朝内的方向
  const probe = { x: em.x + ux * 0.5, y: em.y + uy * 0.5 };
  if (C.pointInPoly(probe, sh.boxPoly) !== insideSign) { ux = -ux; uy = -uy; }
  let transitions = 0; last = null;
  for (let d = -1; d <= 1.0001; d += 0.005) {
    const s = C.classifyPoint({ x: em.x + ux * d, y: em.y + uy * d }, sh);
    if (last !== null && (s === 'box') !== (last === 'box')) transitions++;
    last = s;
  }
  ok('箱体法向扫描只跨越一次边界', transitions === 1, { transitions });
  const inP = { x: em.x + ux * 0.05, y: em.y + uy * 0.05 };   // 内侧5cm
  const outP = { x: em.x - ux * 0.05, y: em.y - uy * 0.05 };  // 外侧5cm
  ok('边界内5cm全遮', C.classifyPoint(inP, sh) === 'box');
  ok('边界外5cm见光', C.classifyPoint(outP, sh) !== 'box');
  // 同一状态重复计算 1000 次结果不变(确定性)
  const ref = C.classifyPoint(inP, sh);
  let stable = true;
  for (let i = 0; i < 1000; i++) if (C.classifyPoint(inP, sh) !== ref) stable = false;
  ok('重复判定1000次完全一致', stable);
}

console.log('== 6. 时间可逆:同一份状态任意时刻重算结果相同 ==');
{
  const st = C.defaultState();
  const times = [300, 480, 720, 900, 1200];
  const ref = times.map(m => {
    const sp = C.solarPosition(35, 200, m);
    return C.classifyPoint(st.points[0], C.buildShadows(st, sp));
  });
  // 打乱顺序再算(模拟时间轴来回拖)
  const order = [720, 300, 1200, 480, 900];
  let reversible = true;
  order.forEach((m, i) => {
    const sp = C.solarPosition(35, 200, m);
    const s = C.classifyPoint(st.points[0], C.buildShadows(st, sp));
    if (s !== ref[times.indexOf(m)]) reversible = false;
  });
  ok('乱序回放与顺序计算一致(无残留状态)', reversible);
}

console.log('== 7. 移动观测箱立即改变邻近测点遮挡 ==');
{
  const st = C.defaultState();
  const sp = C.solarPosition(30, 172, 720);
  // 把测点放在箱体旁边空地,初始为 lit
  st.points = [{ id: 'x', x: st.box.x, y: st.box.y + 5, label: 't' }];
  const sh0 = C.buildShadows(st, sp);
  const before = C.classifyPoint(st.points[0], sh0);
  // 把箱子挪到使阴影多边形恰好覆盖测点
  // 正午阴影朝北偏移,偏移量 = z*k;让箱心南移使投影包住测点
  const k = sp.shadowLenPerMeter;
  const needY = st.points[0].y - st.box.z * k; // 投影中心 y
  st.box.x = st.points[0].x;
  st.box.y = needY;
  const sh1 = C.buildShadows(st, sp);
  const after = C.classifyPoint(st.points[0], sh1);
  ok('挪动前见光', before === 'lit', before);
  ok('挪动后立刻变全遮(box)', after === 'box', after);
}

console.log('== 8. 全天时间线:树下测点受遮时段多于空地 ==');
{
  const st = C.defaultState();
  const tl = C.dayTimeline(st, 30, 172, 5);
  const tree = tl.find(t => t.pointId === 'p1');
  const open = tl.find(t => t.pointId === 'p2');
  ok('树下遮挡分钟数 > 空地', tree.shadeMin > open.shadeMin, { tree: tree.shadeMin, open: open.shadeMin });
  ok('时间线覆盖完整24h', tree.runs[0].from === 0 && tree.runs[tree.runs.length - 1].to === 1440);
  ok('段状态取值合法', tree.runs.every(r => ['lit', 'tree', 'box', 'pole', 'night'].includes(r.state)));
}

console.log('== 9. 光照强度随高度角变化 ==');
{
  const st = C.defaultState();
  const low = C.solarPosition(45, 80, 400);   // 清晨低太阳
  const high = C.solarPosition(45, 80, 720);  // 正午
  const p = { x: 2, y: 2 };
  const wLow = C.pointIrradiance(p, st, low);
  const wHigh = C.pointIrradiance(p, st, high);
  ok('正午辐照 > 清晨辐照', wHigh > wLow, { wHigh, wLow });
  ok('夜间辐照 = 0', C.pointIrradiance(p, st, C.solarPosition(45, 80, 0)) === 0);
  // 取一个几何上确实落在树影圆盘内的点(投影圆心),验证被遮后只剩环境光
  const ir = C.irradiance(high, st);
  const disk = ir.shadows.disks[0];
  const shaded = C.pointIrradiance({ x: disk.cx, y: disk.cy }, st, high);
  ok('遮阴处≈环境光且低于直射点', shaded <= ir.ambient * 1.01 && shaded < wHigh, { shaded, ambient: ir.ambient });
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
