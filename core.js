/* ============================================================
 * 校园气象观测场 —— 纯计算核心(无 DOM / paper 依赖,可在 Node 中测试)
 * 坐标系:场地平面 x 向东、y 向北,单位米;z 为高度(米)
 * ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MetCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEG = Math.PI / 180;

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function mod(n, m) { return ((n % m) + m) % m; }

  /* ---------- 时间:本地真太阳时(分钟,0..1439) ---------- */
  function dayOfYear(year, month, day) {
    var d0 = new Date(year, 0, 0).getTime();
    var d1 = new Date(year, month - 1, day).getTime();
    return Math.round((d1 - d0) / 86400000);
  }

  /* ---------- 太阳位置(NOAA 简化模型) ----------
   * 赤纬 decl(弧度)、时角 H(弧度,正午为 0)
   * 高度角 alt(弧度,-π/2..π/2)
   * 方位角 az:正北起顺时针,0=北 90=东 180=南 270=西
   * 返回水平阴影长度系数 L = h / tan(alt)
   */
  function solarPosition(latDeg, doy, minute) {
    var lat = latDeg * DEG;
    var gamma = 2 * Math.PI / 365 * (doy - 1);
    // Spencer-ish 赤纬公式,误差 <0.2°
    var decl = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma)
      - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma)
      - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);
    var H = (minute / 4 - 180) * DEG; // 真太阳时 12:00 时角为 0
    var sinAlt = Math.sin(lat) * Math.sin(decl) +
      Math.cos(lat) * Math.cos(decl) * Math.cos(H);
    var alt = Math.asin(clamp(sinAlt, -1, 1));
    var cosAz = (Math.sin(decl) - Math.sin(alt) * Math.sin(lat)) /
      (Math.cos(alt) * Math.cos(lat));
    var az = Math.acos(clamp(cosAz, -1, 1)); // 上午(东半,H<0)
    if (H > 0) az = 2 * Math.PI - az;       // 下午转到西半
    az = mod(az, 2 * Math.PI);
    return {
      alt: alt,
      az: az,
      decl: decl,
      hourAngle: H,
      isDay: alt > 0,
      shadowLenPerMeter: alt > 0 ? 1 / Math.tan(alt) : Infinity,
      // 阴影水平方向(与太阳方位相反),北起顺时针
      shadowAz: mod(az + Math.PI, 2 * Math.PI)
    };
  }

  /* ---------- 日出 / 日落(真太阳时分钟,极昼极夜返回 null) ---------- */
  function sunriseSet(latDeg, doy) {
    var lat = latDeg * DEG;
    var gamma = 2 * Math.PI / 365 * (doy - 1);
    var decl = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma)
      - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma)
      - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);
    var c = -Math.tan(lat) * Math.tan(decl);
    if (c >= 1) return { sunrise: null, sunset: null, polar: 'night' };
    if (c <= -1) return { sunrise: null, sunset: null, polar: 'day' };
    var H0 = Math.acos(c); // 弧度
    var sr = 720 - 4 * H0 / DEG;
    var ss = 720 + 4 * H0 / DEG;
    return { sunrise: sr, sunset: ss, polar: null };
  }

  /* ---------- 阴影方向 → 场地坐标偏移(米) ----------
   * 阴影方位角 N 起顺时针:东向分量 = sin,北向分量 = cos
   */
  function shadowOffset(lenMeters, shadowAz) {
    return { x: lenMeters * Math.sin(shadowAz), y: lenMeters * Math.cos(shadowAz) };
  }

  /* ---------- 默认场景 ---------- */
  function defaultState() {
    return {
      field: { w: 40, h: 26 },
      // 旗杆(竖直细杆)
      pole: { x: 8, y: 7, height: 10 },
      // 树冠:简化为若干 3D 圆盘(圆心、半径、高度)
      trees: [
        { x: 26, y: 17, r: 4.2, z: 4.5, name: '主树冠' },
        { x: 33, y: 10, r: 2.8, z: 3.6, name: '小树冠' },
        { x: 20, y: 21, r: 2.4, z: 3.2, name: '侧树冠' }
      ],
      // 气象观测箱(百叶箱):占地矩形 w×d,顶部高度 z
      box: { x: 14, y: 12, w: 2.6, d: 1.8, z: 2.0 },
      // 预置两个测点
      points: [
        { id: 'p1', x: 26, y: 17, label: '测点A(树下)' },
        { id: 'p2', x: 10, y: 20, label: '测点B(空地)' }
      ]
    };
  }

  /* ---------- 矩形四角 ---------- */
  function rectCorners(b) {
    var hw = b.w / 2, hd = b.d / 2;
    return [
      { x: b.x - hw, y: b.y - hd },
      { x: b.x + hw, y: b.y - hd },
      { x: b.x + hw, y: b.y + hd },
      { x: b.x - hw, y: b.y + hd }
    ];
  }

  /* ---------- Andrew 单调链凸包 ---------- */
  function convexHull(points) {
    var pts = points.slice().sort(function (a, b) {
      return a.x === b.x ? a.y - b.y : a.x - b.x;
    });
    function cross(o, a, b) {
      return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    }
    var lower = [];
    pts.forEach(function (p) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0)
        lower.pop();
      lower.push(p);
    });
    var upper = [];
    for (var i = pts.length - 1; i >= 0; i--) {
      var p = pts[i];
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0)
        upper.pop();
      upper.push(p);
    }
    lower.pop(); upper.pop();
    return lower.concat(upper);
  }

  /* ---------- 计算当前时刻全部阴影(地面投影多边形) ----------
   * 每个圆盘/箱体投影为平行光平移后的凸多边形;杆为线段。
   * 返回 { disks:[{cx,cy,r,offset}], boxPoly:[{x,y}], pole:{from,to}, isDay, alt, az, k }
   */
  function buildShadows(state, sp) {
    var out = {
      isDay: sp.isDay, alt: sp.alt, az: sp.az,
      k: sp.isDay ? sp.shadowLenPerMeter : Infinity,
      disks: [], boxPoly: null, pole: null
    };
    if (!sp.isDay) return out;
    // 低空(<2°)影长趋于无穷,截断到 120m/倍高,保证画布与栅格不溢出
    var k = sp.shadowLenPerMeter;
    if (!isFinite(k) || k > 120) k = 120;
    // 树冠:高度 z 的圆盘 → 地面等半径圆,圆心平移 z·k(沿阴影方位)
    state.trees.forEach(function (t) {
      var off = shadowOffset(t.z * k, sp.shadowAz);
      out.disks.push({
        cx: t.x + off.x, cy: t.y + off.y, r: t.r,
        ox: off.x, oy: off.y
      });
    });
    // 观测箱:顶面四角沿光线平移到地面,取凸包
    var corners = rectCorners(state.box);
    var shifted = corners.map(function (c) {
      var off = shadowOffset(state.box.z * k, sp.shadowAz);
      return { x: c.x + off.x, y: c.y + off.y };
    });
    out.boxPoly = convexHull(corners.concat(shifted));
    // 旗杆:杆顶投影
    var po = shadowOffset(state.pole.height * k, sp.shadowAz);
    out.pole = {
      from: { x: state.pole.x, y: state.pole.y },
      to: { x: state.pole.x + po.x, y: state.pole.y + po.y }
    };
    return out;
  }

  /* ---------- 点到线段距离 ---------- */
  function distToSegment(p, a, b) {
    var dx = b.x - a.x, dy = b.y - a.y;
    var l2 = dx * dx + dy * dy;
    if (l2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
    var t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l2, 0, 1);
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  }

  /* ---------- 点在多边形内(射线法) ---------- */
  function pointInPoly(p, poly) {
    var inside = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
      if (((yi > p.y) !== (yj > p.y)) &&
        (p.x < (xj - xi) * (p.y - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }

  function pointInCircle(p, c) {
    var dx = p.x - c.cx, dy = p.y - c.cy;
    return dx * dx + dy * dy <= c.r * c.r;
  }

  /* ---------- 某点在给定阴影集合下的遮挡判定 ----------
   * 返回 'tree' | 'box' | 'pole' | 'lit'
   * 带 2cm 容差,临界位置结果稳定(浮点边界不抖动)
   */
  var EDGE_EPS = 0.02;
  function classifyPoint(p, shadows) {
    if (!shadows.isDay) return 'night';
    for (var i = 0; i < shadows.disks.length; i++) {
      var d = shadows.disks[i];
      if (pointInCircle(p, d)) return 'tree';
    }
    if (shadows.boxPoly && pointInPoly(p, shadows.boxPoly)) return 'box';
    if (shadows.pole && distToSegment(p, shadows.pole.from, shadows.pole.to) <= EDGE_EPS)
      return 'pole';
    return 'lit';
  }

  /* ---------- 光照强度 W/m² ----------
   * 大气外约 1361;晴朗天简化:直射 ∝ sin(alt) × 透过率,
   * 被遮挡时只剩环境散射(取 15%)。
   */
  function irradiance(sp, state) {
    if (!sp.isDay) return 0;
    var sinAlt = Math.sin(sp.alt);
    var trans = Math.pow(0.7, 1 / Math.max(sinAlt, 0.03)); // 大气路径衰减
    var direct = 1361 * sinAlt * trans;
    var ambient = direct * 0.15;
    var sh = buildShadows(state, sp);
    return { direct: direct, ambient: ambient, shadows: sh };
  }

  function pointIrradiance(p, state, sp) {
    if (!sp.isDay) return 0;
    var ir = irradiance(sp, state);
    var cls = classifyPoint(p, ir.shadows);
    return cls === 'lit' ? ir.direct + ir.ambient : ir.ambient;
  }

  /* ---------- 全天遮挡时段(时间轴回放用的纯函数) ----------
   * 步长 stepMin 分钟,对每个测点逐分钟采样并合并同状态段。
   * 返回 [{pointId, runs:[{from,to,state}], litMin, shadeMin, dayMin}]
   */
  function dayTimeline(state, latDeg, doy, stepMin) {
    stepMin = stepMin || 5;
    var rs = sunriseSet(latDeg, doy);
    return state.points.map(function (pt) {
      var runs = [];
      var litMin = 0, shadeMin = 0;
      var prev = null, runStart = 0;
      for (var m = 0; m <= 1440; m += stepMin) {
        var sp = solarPosition(latDeg, doy, m);
        var st = classifyPoint(pt, buildShadows(state, sp));
        if (st !== prev) {
          if (prev !== null) runs.push({ from: runStart, to: m, state: prev });
          prev = st; runStart = m;
        }
        if (st === 'lit') litMin += stepMin;
        else if (st !== 'night') shadeMin += stepMin;
      }
      if (prev !== null) runs.push({ from: runStart, to: 1440, state: prev });
      return {
        pointId: pt.id, runs: runs,
        litMin: litMin, shadeMin: shadeMin,
        dayMin: rs.polar === 'day' ? 1440 : (rs.sunset ? rs.sunset - rs.sunrise : 0),
        sunrise: rs.sunrise, sunset: rs.sunset, polar: rs.polar
      };
    });
  }

  /* ---------- 网格明暗(供 heatmap 栅格化) ----------
   * 对每个格心做 classify;返回归一化亮度 0..1
   */
  function cellBrightness(gx, gy, state, sp, sh) {
    if (!sp.isDay) return 0;
    var ir = irradiance(sp, state);
    var p = { x: gx, y: gy };
    var cls = classifyPoint(p, sh);
    var w = cls === 'lit' ? (ir.direct + ir.ambient) : ir.ambient;
    // 用正午最大可能值归一化
    var maxW = 1361 * 1.0 * 0.7 + 1361 * 0.7 * 0.15;
    return clamp(w / maxW, 0, 1);
  }

  return {
    DEG: DEG,
    clamp: clamp,
    mod: mod,
    dayOfYear: dayOfYear,
    solarPosition: solarPosition,
    sunriseSet: sunriseSet,
    shadowOffset: shadowOffset,
    defaultState: defaultState,
    rectCorners: rectCorners,
    convexHull: convexHull,
    buildShadows: buildShadows,
    distToSegment: distToSegment,
    pointInPoly: pointInPoly,
    pointInCircle: pointInCircle,
    classifyPoint: classifyPoint,
    irradiance: irradiance,
    pointIrradiance: pointIrradiance,
    dayTimeline: dayTimeline,
    cellBrightness: cellBrightness,
    EDGE_EPS: EDGE_EPS
  };
});
