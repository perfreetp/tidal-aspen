/* ============================================================
 * 校园气象观测场 —— Paper.js 视图与交互层
 * 依赖:paper.js(全局 paper)、core.js(全局 MetCore)
 * ============================================================ */
(function () {
  'use strict';
  var C = window.MetCore;
  var paper = window.paper;

  /* ---------------- 画布与坐标 ---------------- */
  var FIELD_W = 40, FIELD_H = 26;          // 场地(米)
  var SCALE = 25;                          // 像素/米
  var PAD = 18;

  // 场地坐标(米,x东 y北)→ 画布像素
  function X(mx) { return PAD + mx * SCALE; }
  function Y(my) { return PAD + (FIELD_H - my) * SCALE; }
  function P(mx, my) { return new paper.Point(X(mx), Y(my)); }
  // 画布像素 → 场地坐标
  function toMeter(pp) {
    return { x: (pp.x - PAD) / SCALE, y: FIELD_H - (pp.y - PAD) / SCALE };
  }

  /* ---------------- 运行状态 ---------------- */
  var state = C.defaultState();
  var lat = 30, doy = C.dayOfYear(2026, 6, 22), minute = 720;
  var playing = false, playTimer = null;
  var lastTimeline = null;

  /* ---------------- DOM ---------------- */
  var el = function (id) { return document.getElementById(id); };
  var heatCanvas = el('heatmap');
  var barCanvas = el('barcanvas');
  var hctx = heatCanvas.getContext('2d');
  var bctx = barCanvas.getContext('2d');

  /* ---------------- Paper 图层 ---------------- */
  var gridLayer, shadowLayer, objectLayer;
  var dragTarget = null;
  var pointGroups = {}, boxGroup = null;

  paper.setup(el('paperCanvas'));

  function makeLayers() {
    gridLayer = new paper.Layer();
    shadowLayer = new paper.Layer();
    objectLayer = new paper.Layer();
  }

  /* ---------------- 静态底图:网格、指北针、比例尺 ---------------- */
  function drawGrid() {
    gridLayer.activate();
    // 不画不透明底色:草地明暗由下层 heatmap canvas 提供,此处保持透明
    var border = new paper.Path.Rectangle({
      point: P(0, 0), size: [FIELD_W * SCALE, FIELD_H * SCALE],
      strokeColor: '#8a9a7b', strokeWidth: 1.5, fillColor: null
    });
    border.sendToBack();
    for (var gx = 5; gx < FIELD_W; gx += 5) {
      new paper.Path.Line({
        from: P(gx, 0), to: P(gx, FIELD_H),
        strokeColor: '#d4ddc9', strokeWidth: 1
      });
    }
    for (var gy = 5; gy < FIELD_H; gy += 5) {
      new paper.Path.Line({
        from: P(0, gy), to: P(FIELD_W, gy),
        strokeColor: '#d4ddc9', strokeWidth: 1
      });
    }
    // 指北针(左上角)
    var nc = P(2.4, FIELD_H - 2.4);
    new paper.Path.Circle({ center: nc, radius: 15, fillColor: 'rgba(255,255,255,0.85)', strokeColor: '#555' });
    new paper.Path({
      segments: [[nc.x, nc.y - 11], [nc.x - 5, nc.y + 6], [nc.x, nc.y + 2], [nc.x + 5, nc.y + 6]],
      closed: true, fillColor: '#c0392b'
    });
    new paper.PointText({ point: [nc.x, nc.y - 17], content: 'N', justification: 'center', fillColor: '#333', fontSize: 13, fontWeight: 'bold' });
    // 比例尺(右下角,10 m)
    var sy = 1.6, sx0 = FIELD_W - 12;
    new paper.Path.Line({ from: P(sx0, sy), to: P(sx0 + 10, sy), strokeColor: '#444', strokeWidth: 3 });
    new paper.Path.Line({ from: P(sx0, sy - 0.35), to: P(sx0, sy + 0.35), strokeColor: '#444', strokeWidth: 2 });
    new paper.Path.Line({ from: P(sx0 + 10, sy - 0.35), to: P(sx0 + 10, sy + 0.35), strokeColor: '#444', strokeWidth: 2 });
    new paper.PointText({ point: P(sx0 + 5, sy + 1.1), content: '10 m', justification: 'center', fillColor: '#444', fontSize: 11 });
  }

  /* ---------------- 物体绘制 ---------------- */
  function drawTreeCanopy(t) {
    // 树干(从地面到冠层高度 z)
    new paper.Path.Rectangle({
      point: new paper.Point(X(t.x) - 4, Y(0)),
      size: [8, t.z * SCALE],
      fillColor: '#7a5230'
    });
    // 树冠俯视:绿色圆 + 深浅同心环
    new paper.Path.Circle({ center: P(t.x, t.y), radius: t.r * SCALE, fillColor: '#3f7d3a', opacity: 0.92 });
    new paper.Path.Circle({ center: P(t.x - t.r * 0.25, t.y + t.r * 0.25), radius: t.r * SCALE * 0.55, fillColor: '#56a04d', opacity: 0.7 });
    new paper.Path.Circle({ center: P(t.x, t.y), radius: t.r * SCALE, strokeColor: '#2c5a28', strokeWidth: 1.5, fillColor: null });
    new paper.PointText({
      point: new paper.Point(X(t.x), Y(t.y) + 4), content: t.name,
      justification: 'center', fillColor: '#fff', fontSize: 11, fontWeight: 'bold'
    });
  }

  function drawPole(p) {
    new paper.Path.Circle({ center: P(p.x, p.y), radius: 5, fillColor: '#444' });
    new paper.Path.Circle({ center: P(p.x, p.y), radius: 2, fillColor: '#c0392b' });
    new paper.PointText({
      point: new paper.Point(X(p.x), Y(p.y) - 9), content: '旗杆 ' + p.height + 'm',
      justification: 'center', fillColor: '#333', fontSize: 11
    });
  }

  function drawBox(b) {
    boxGroup = new paper.Group();
    var rect = new paper.Path.Rectangle({
      from: P(b.x - b.w / 2, b.y - b.d / 2),
      to: P(b.x + b.w / 2, b.y + b.d / 2),
      radius: new paper.Size(4, 4),
      fillColor: '#f4f1e6', strokeColor: '#8c7a4b', strokeWidth: 2
    });
    boxGroup.addChild(rect);
    // 百叶条纹
    for (var i = 1; i < 4; i++) {
      var yy = b.y - b.d / 2 + b.d * i / 4;
      boxGroup.addChild(new paper.Path.Line({ from: P(b.x - b.w / 2 + 0.15, yy), to: P(b.x + b.w / 2 - 0.15, yy), strokeColor: '#b3a679', strokeWidth: 1 }));
    }
    // 四条支腿
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (s) {
      boxGroup.addChild(new paper.Path.Circle({ center: P(b.x + s[0] * b.w / 2 * 0.85, b.y + s[1] * b.d / 2 * 0.8), radius: 2.5, fillColor: '#6b5d3a' }));
    });
    boxGroup.addChild(new paper.PointText({
      point: new paper.Point(X(b.x), Y(b.y + b.d / 2) - 8), content: '气象箱',
      justification: 'center', fillColor: '#5a4d2b', fontSize: 11, fontWeight: 'bold'
    }));
    boxGroup.data = { kind: 'box' };
  }

  function drawPoints() {
    state.points.forEach(function (pt) {
      var g = new paper.Group();
      g.addChild(new paper.Path.Circle({ center: P(pt.x, pt.y), radius: 9, strokeColor: '#1565c0', strokeWidth: 2.5, fillColor: 'rgba(255,255,255,0.55)' }));
      g.addChild(new paper.Path.Circle({ center: P(pt.x, pt.y), radius: 3.5, fillColor: '#1565c0' }));
      g.addChild(new paper.PointText({
        point: new paper.Point(X(pt.x), Y(pt.y) - 13), content: pt.label,
        justification: 'center', fillColor: '#0d47a1', fontSize: 11, fontWeight: 'bold'
      }));
      g.data = {
        kind: 'point', id: pt.id,
        ring: g.children[0], dot: g.children[1], tag: g.children[2]
      };
      pointGroups[pt.id] = g;
    });
  }

  function buildObjects() {
    objectLayer.activate();
    state.trees.forEach(drawTreeCanopy);
    drawPole(state.pole);
    drawBox(state.box);
    drawPoints();
  }

  /* ---------------- 阴影层重建 ---------------- */
  var SHADOW_COLOR = '#3a4a6b';
  function clearLayer(l) { l.removeChildren(); l.activate(); }

  function drawShadows(sh) {
    clearLayer(shadowLayer);
    if (!sh.isDay) return;
    // 树冠圆盘投影
    sh.disks.forEach(function (d) {
      new paper.Path.Circle({
        center: new paper.Point(X(d.cx), Y(d.cy)), radius: d.r * SCALE,
        fillColor: SHADOW_COLOR, opacity: 0.22
      });
    });
    // 观测箱投影多边形
    if (sh.boxPoly) {
      new paper.Path({
        segments: sh.boxPoly.map(function (q) { return P(q.x, q.y); }),
        closed: true, fillColor: SHADOW_COLOR, opacity: 0.28
      });
    }
    // 旗杆影线
    if (sh.pole) {
      new paper.Path.Line({
        from: P(sh.pole.from.x, sh.pole.from.y), to: P(sh.pole.to.x, sh.pole.to.y),
        strokeColor: SHADOW_COLOR, strokeWidth: 4, strokeCap: 'round', opacity: 0.45
      });
    }
  }

  /* ---------------- 地面明暗栅格(原生 canvas) ---------------- */
  var HEAT_STEP = 0.8; // 米/格
  function renderHeatmap(sp, sh) {
    hctx.clearRect(0, 0, heatCanvas.width, heatCanvas.height);
    if (!sp.isDay) {
      hctx.fillStyle = 'rgba(20,30,55,0.55)';
      hctx.fillRect(0, 0, heatCanvas.width, heatCanvas.height);
      return;
    }
    var ir = C.irradiance(sp, state);
    var maxW = 1361 * 0.7 + 1361 * 0.7 * 0.15;
    var cellPx = HEAT_STEP * SCALE;
    for (var mx = 0; mx <= FIELD_W; mx += HEAT_STEP) {
      for (var my = 0; my <= FIELD_H; my += HEAT_STEP) {
        var cls = C.classifyPoint({ x: mx, y: my }, sh);
        var w = cls === 'lit' ? ir.direct + ir.ambient : ir.ambient;
        var b = C.clamp(w / maxW, 0, 1);
        // 草色:亮度 b 0..1 → 暗黄绿到亮暖绿
        var r = Math.round(120 + 110 * b);
        var g = Math.round(135 + 105 * b);
        var bl = Math.round(95 + 80 * b);
        hctx.fillStyle = 'rgb(' + r + ',' + g + ',' + bl + ')';
        hctx.fillRect(X(mx) - cellPx / 2, Y(my) - cellPx / 2, cellPx + 1, cellPx + 1);
      }
    }
  }

  /* ---------------- 测点当前状态着色 ---------------- */
  function updatePointStates(sh, sp) {
    state.points.forEach(function (pt) {
      var g = pointGroups[pt.id];
      if (!g) return;
      var cls = C.classifyPoint(pt, sh);
      var color, text;
      if (cls === 'night') { color = '#5c6b80'; text = '夜间'; }
      else if (cls === 'lit') { color = '#e67e22'; text = '见光'; }
      else if (cls === 'tree') { color = '#2e7d32'; text = '树冠遮阴'; }
      else if (cls === 'box') { color = '#6d4c41'; text = '箱体遮阴'; }
      else { color = '#455a64'; text = '杆影'; }
      g.data.ring.strokeColor = color;
      g.data.dot.fillColor = color;
      g.data.status = cls;
      g.data.statusText = text;
    });
  }

  /* ---------------- 全天遮挡条 ---------------- */
  var STATE_COLORS = {
    lit: '#f5a623', tree: '#2e7d32', box: '#8d6e63', pole: '#546e7a', night: '#2a3346'
  };
  function mToX(m, w) { return (m / 1440) * w; }
  function hhmm(m) {
    var h = Math.floor(m / 60), mm = Math.round(m % 60);
    if (mm === 60) { h++; mm = 0; }
    return (h < 10 ? '0' : '') + h + ':' + (mm < 10 ? '0' : '') + mm;
  }

  function renderBars() {
    var W = barCanvas.width, H = barCanvas.height;
    bctx.clearRect(0, 0, W, H);
    var trackH = 26, gap = 14, top0 = 8;
    lastTimeline = C.dayTimeline(state, lat, doy, 5);
    lastTimeline.forEach(function (tl, idx) {
      var top = top0 + idx * (trackH + gap + 18);
      var pt = state.points[idx];
      bctx.fillStyle = '#333';
      bctx.font = 'bold 12px sans-serif';
      bctx.textAlign = 'left';
      bctx.fillText(pt.label, 0, top - 0 + 0);
      // 底色(夜)
      bctx.fillStyle = STATE_COLORS.night;
      bctx.fillRect(0, top + 14, W, trackH);
      // 各状态段
      tl.runs.forEach(function (r) {
        if (r.state === 'night') return;
        bctx.fillStyle = STATE_COLORS[r.state];
        bctx.fillRect(mToX(r.from, W), top + 14, Math.max(1, mToX(r.to - r.from, W)), trackH);
      });
      // 日出日落刻度
      bctx.strokeStyle = '#888';
      bctx.lineWidth = 1;
      [tl.sunrise, tl.sunset].forEach(function (m) {
        if (m == null) return;
        var xx = mToX(m, W);
        bctx.beginPath(); bctx.moveTo(xx, top + 10); bctx.lineTo(xx, top + 14 + trackH + 4); bctx.stroke();
      });
      // 小时刻度
      bctx.fillStyle = '#777';
      bctx.font = '10px sans-serif';
      bctx.textAlign = 'center';
      for (var h = 0; h <= 24; h += 3) {
        bctx.fillText(String(h).padStart(2, '0') + ':00', mToX(h * 60, W), top + 14 + trackH + 15);
      }
      // 统计
      bctx.textAlign = 'right';
      bctx.fillStyle = '#555';
      bctx.font = '11px sans-serif';
      bctx.fillText('见光 ' + Math.round(tl.litMin / 6) / 10 + 'h · 被遮 ' + Math.round(tl.shadeMin / 6) / 10 + 'h', W, top + 2);
    });
    drawNowMarker();
  }

  function drawNowMarker() {
    if (!lastTimeline) return;
    var W = barCanvas.width, H = barCanvas.height;
    var xx = mToX(minute, W);
    bctx.strokeStyle = '#d32f2f';
    bctx.lineWidth = 2;
    bctx.beginPath(); bctx.moveTo(xx, 4); bctx.lineTo(xx, H - 6); bctx.stroke();
    bctx.fillStyle = '#d32f2f';
    bctx.beginPath();
    bctx.moveTo(xx - 5, 2); bctx.lineTo(xx + 5, 2); bctx.lineTo(xx, 9); bctx.closePath(); bctx.fill();
  }

  /* ---------------- 读数面板 ---------------- */
  function azCardinal(azDeg) {
    var names = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
    return names[Math.round(azDeg / 45) % 8];
  }
  function updateReadouts(sp) {
    el('altVal').textContent = sp.isDay ? (sp.alt / C.DEG).toFixed(1) + '°' : '—';
    el('azVal').textContent = sp.isDay ? (sp.az / C.DEG).toFixed(1) + '° (' + azCardinal(sp.az / C.DEG) + ')' : '—';
    var kShown = isFinite(sp.shadowLenPerMeter) ? Math.min(sp.shadowLenPerMeter, 120) : 120;
    el('shadowVal').textContent = sp.isDay ? (state.pole.height * kShown).toFixed(2) + ' m' : '—';
    el('timeVal').textContent = hhmm(minute);
    var rs = C.sunriseSet(lat, doy);
    el('sunrsVal').textContent = rs.sunrise == null ? ('极' + (rs.polar === 'day' ? '昼' : '夜')) : hhmm(rs.sunrise) + ' / ' + hhmm(rs.sunset);
    // 测点实时状态
    var sh = C.buildShadows(state, sp);
    var html = state.points.map(function (pt) {
      var g = pointGroups[pt.id];
      var w = C.pointIrradiance(pt, state, sp);
      var stTxt = g ? g.data.statusText : '';
      return '<span class="chip"><b>' + pt.label + '</b>:' + stTxt +
        ' · 辐照 <b>' + Math.round(w) + '</b> W/m²</span>';
    }).join('');
    el('pointStatus').innerHTML = html;
  }

  /* ---------------- 总渲染(纯函数驱动,可任意回放) ---------------- */
  function render() {
    var sp = C.solarPosition(lat, doy, minute);
    var sh = C.buildShadows(state, sp);
    renderHeatmap(sp, sh);
    drawShadows(sh);
    updatePointStates(sh, sp);
    updateReadouts(sp);
    renderBars();
    paper.view.update();
  }

  /* ---------------- 拖拽:测点与观测箱 ---------------- */
  paper.view.on('mousedown', function (e) {
    var hit = paper.project.hitTest(e.point, { tolerance: 12, fill: true, stroke: true });
    dragTarget = null;
    if (!hit) return;
    var g = hit.item;
    while (g && !g.data.kind) g = g.parent;
    if (!g) return;
    if (g.data.kind === 'point') dragTarget = { type: 'point', id: g.data.id };
    else if (g.data.kind === 'box') dragTarget = { type: 'box' };
  });

  paper.view.on('mousedrag', function (e) {
    if (!dragTarget) return;
    var m = toMeter(e.point);
    if (dragTarget.type === 'point') {
      var pt = state.points.filter(function (p) { return p.id === dragTarget.id; })[0];
      pt.x = C.clamp(m.x, 0.5, FIELD_W - 0.5);
      pt.y = C.clamp(m.y, 0.5, FIELD_H - 0.5);
      rebuildObjectLayer();
    } else if (dragTarget.type === 'box') {
      state.box.x = C.clamp(m.x, state.box.w / 2, FIELD_W - state.box.w / 2);
      state.box.y = C.clamp(m.y, state.box.d / 2, FIELD_H - state.box.d / 2);
      rebuildObjectLayer();
    }
    render();
  });

  paper.view.on('mouseup', function () { dragTarget = null; });
  paper.view.on('mouseenter', function (e) {
    var hit = paper.project.hitTest(e.point, { tolerance: 12, fill: true, stroke: true });
    paper.view.element.style.cursor = hit ? 'grab' : 'default';
  });

  function rebuildObjectLayer() {
    objectLayer.removeChildren();
    boxGroup = null; pointGroups = {};
    objectLayer.activate();
    state.trees.forEach(drawTreeCanopy);
    drawPole(state.pole);
    drawBox(state.box);
    drawPoints();
  }

  /* ---------------- 控件 ---------------- */
  function syncControls() {
    el('timeSlider').value = minute;
    el('latSlider').value = lat;
    el('latNum').value = lat;
  }

  el('timeSlider').addEventListener('input', function (e) {
    minute = parseInt(e.target.value, 10);
    render();
  });
  el('latSlider').addEventListener('input', function (e) {
    lat = parseInt(e.target.value, 10);
    el('latNum').value = lat;
    render();
  });
  el('latNum').addEventListener('change', function (e) {
    lat = C.clamp(parseInt(e.target.value, 10) || 0, -66, 66);
    el('latSlider').value = lat;
    render();
  });
  el('dateInput').addEventListener('change', function (e) {
    var parts = e.target.value.split('-');
    doy = C.dayOfYear(parseInt(parts[0], 10), parseInt(parts[1], 10), parseInt(parts[2], 10));
    e.target.dataset.raw = e.target.value;
    render();
  });
  el('playBtn').addEventListener('click', function () {
    playing = !playing;
    el('playBtn').textContent = playing ? '⏸ 暂停' : '▶ 播放';
    if (playing) {
      playTimer = setInterval(function () {
        minute = minute >= 1435 ? 0 : minute + 5;
        el('timeSlider').value = minute;
        render();
      }, 120);
    } else {
      clearInterval(playTimer);
    }
  });
  el('resetBtn').addEventListener('click', function () {
    state = C.defaultState();
    rebuildObjectLayer();
    render();
  });
  // 观测箱微调按钮(每次 5cm,用于逼近临界位置)
  el('nudge').addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-dx]');
    if (!btn) return;
    var d = (parseFloat(btn.dataset.step) || 0.05);
    state.box.x = C.clamp(state.box.x + parseFloat(btn.dataset.dx) * d, state.box.w / 2, FIELD_W - state.box.w / 2);
    state.box.y = C.clamp(state.box.y + parseFloat(btn.dataset.dy) * d, state.box.d / 2, FIELD_H - state.box.d / 2);
    rebuildObjectLayer();
    render();
  });

  /* ---------------- 启动 ---------------- */
  makeLayers();
  drawGrid();
  buildObjects();
  el('dateInput').value = '2026-06-22';
  syncControls();
  render();

  // 测试钩子(浏览器中挂在 window,不影响正常使用)
  window.__metSim = {
    getState: function () { return state; },
    render: render
  };
})();
