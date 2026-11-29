/* 端到端冒烟测试:用最小 Paper/DOM 桩在 Node 中加载真实 app.js
 * node tests/test-smoke.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const C = require('../core.js');

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  PASS', name); }
  else { fail++; console.log('  FAIL', name, extra !== undefined ? JSON.stringify(extra) : ''); }
}

/* ---------- Paper.js 桩:记录绘制调用,保留几何与 data ---------- */
function makeItem(kind) {
  return {
    kind, children: [], segments: [], data: {}, style: {}, parent: null,
    remove() { this.removed = true; },
    removeChildren() { this.children = []; },
    addChild(c) { c.parent = this; this.children.push(c); return c; },
    sendToBack() {}, activate() {},
    set fillColor(v) { this._fill = v; }, get fillColor() { return this._fill; },
    set strokeColor(v) { this._stroke = v; }, get strokeColor() { return this._stroke; },
    set strokeWidth(v) { this._sw = v; }, get strokeWidth() { return this._sw; },
    set opacity(v) { this._op = v; }, get opacity() { return this._op; },
    set content(v) { this._content = v; }, get content() { return this._content; }
  };
}
function fakePoint(x, y) { return { x, y }; }
const layers = [];
let activeLayer = null;
const viewHandlers = {};
let nextHit = null;
const PaperStub = {
  Point: function (x, y) { this.x = x; this.y = y; },
  Size: function (w, h) { this.width = w; this.height = h; },
  Layer: function () { const l = makeItem('layer'); layers.push(l); activeLayer = l; this._l = l; return l; },
  Group: function () { const g = makeItem('group'); if (activeLayer) activeLayer.addChild(g); return g; },
  PointText: function (o) { return Object.assign(makeItem('text'), o); },
  Path: Object.assign(function (o) {
    const it = Object.assign(makeItem('path'), o || {});
    if (activeLayer) activeLayer.addChild(it); return it;
  }, {
    Line: function (o) { const it = Object.assign(makeItem('line'), o); if (activeLayer) activeLayer.addChild(it); return it; },
    Rectangle: function (o) { const it = Object.assign(makeItem('rect'), o); if (activeLayer) activeLayer.addChild(it); return it; },
    Circle: function (o) { const it = Object.assign(makeItem('circle'), o); if (activeLayer) activeLayer.addChild(it); return it; }
  }),
  project: {
    hitTest() { return nextHit; } // 拖拽用例中按需注入
  },
  view: {
    on(ev, fn) { viewHandlers[ev] = fn; },
    update() {}, element: { style: {} }
  },
  setup() {}
};

/* ---------- DOM 桩 ---------- */
const elements = {};
function makeEl(id) {
  return elements[id] || (elements[id] = {
    id, value: '', textContent: '', innerHTML: '', dataset: {}, style: {},
    listeners: {}, width: 1000, height: 686,
    getContext() { return new Proxy({}, { get: () => () => ({}) , set: () => true }); },
    addEventListener(ev, fn) { this.listeners[ev] = fn; },
    closest() { return null; }
  });
}
['heatmap', 'paperCanvas', 'barcanvas', 'timeSlider', 'latSlider', 'latNum',
  'dateInput', 'playBtn', 'resetBtn', 'nudge', 'altVal', 'azVal', 'shadowVal',
  'timeVal', 'sunrsVal', 'pointStatus'].forEach(makeEl);
makeEl('latNum').value = '30';
makeEl('timeSlider').value = '720';

const sandbox = {
  window: {}, console, setInterval, clearInterval,
  document: { getElementById: makeEl },
  module: { exports: {} }
};
sandbox.window.MetCore = C;
sandbox.window.paper = PaperStub;
sandbox.self = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

// 先执行 core.js(UMD 挂到 self)
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'core.js'), 'utf8'), sandbox);
// 再执行 app.js
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8'), sandbox);

console.log('== 10. 启动渲染不报错,读数面板已填充 ==');
ok('高度角读数已渲染', elements.altVal.textContent.includes('°'), elements.altVal.textContent);
ok('时间显示 12:00', elements.timeVal.textContent === '12:00', elements.timeVal.textContent);
ok('旗杆影长已计算', elements.shadowVal.textContent.endsWith('m'), elements.shadowVal.textContent);
ok('两测点状态芯片已生成', (elements.pointStatus.innerHTML.match(/chip/g) || []).length === 2);

console.log('== 11. 时间轴回拖:读数随时刻变化且可还原 ==');
const noonAlt = elements.altVal.textContent;
elements.timeSlider.value = '600';
elements.timeSlider.listeners.input({ target: { value: '600' } });
const tenAlt = elements.altVal.textContent;
ok('10:00 高度角低于正午', parseFloat(tenAlt) < parseFloat(noonAlt), { tenAlt, noonAlt });
elements.timeSlider.value = '720';
elements.timeSlider.listeners.input({ target: { value: '720' } });
ok('拖回12:00读数完全还原', elements.altVal.textContent === noonAlt, elements.altVal.textContent);

console.log('== 12. 夜间:无阴影、辐照为 0 ==');
elements.timeSlider.value = '0';
elements.timeSlider.listeners.input({ target: { value: '0' } });
ok('午夜高度角显示 —', elements.altVal.textContent === '—');
ok('午夜辐照芯片为 0', elements.pointStatus.innerHTML.includes('>0< W/m²') || elements.pointStatus.innerHTML.includes('>0</b> W/m²'), elements.pointStatus.innerHTML);
elements.timeSlider.value = '720';
elements.timeSlider.listeners.input({ target: { value: '720' } });

console.log('== 13. 纬度/日期改变触发重算 ==');
elements.latSlider.value = '45';
elements.latSlider.listeners.input({ target: { value: '45' } });
ok('纬度45°正午高度角≈45°(春分需改日期;此处夏至应更高)', parseFloat(elements.altVal.textContent) > 45, elements.altVal.textContent);
elements.latSlider.value = '30';
elements.latSlider.listeners.input({ target: { value: '30' } });

console.log('== 14. 临界场景:移动箱体使测点从见光变全遮(经 core 几何验证 UI 链路) ==');
{
  // 直接通过滑块控件触发的 render 内部调用 core;这里复刻 UI 会做的操作序列:
  // 找一个时刻,把箱体移动到使 p2 进入阴影,验证 classify 立即翻转且遮挡条同步
  const st = C.defaultState();
  const sp = C.solarPosition(30, C.dayOfYear(2026, 6, 22), 720);
  const target = { x: st.box.x, y: st.box.y + 5 };
  ok('移动前目标点见光', C.classifyPoint(target, C.buildShadows(st, sp)) === 'lit');
  const k = sp.shadowLenPerMeter;
  st.box.x = target.x;
  st.box.y = target.y - st.box.z * k; // 投影中心压到目标点
  const after = C.classifyPoint(target, C.buildShadows(st, sp));
  ok('移动后同一帧变全遮', after === 'box', after);
  // 沿垂直阴影方向(东西向)横移箱体,测跨越多边形侧边;用几何找真实边界
  const poly = C.buildShadows(st, sp).boxPoly;
  let exitStep = null;
  for (let d = 0.05; d < 4; d += 0.05) {
    const moved = JSON.parse(JSON.stringify(st));
    moved.box.x += d;
    if (C.classifyPoint(target, C.buildShadows(moved, sp)) !== 'box') { exitStep = d; break; }
  }
  ok('横移后存在明确退出距离且≤4m', exitStep !== null, { exitStep });
  // 退出距离两侧状态确定:退出点-5cm 仍遮,退出点+5cm 见光(2cm 容差内稳定)
  const stA = JSON.parse(JSON.stringify(st)); stA.box.x += exitStep - 0.05;
  const stB = JSON.parse(JSON.stringify(st)); stB.box.x += exitStep + 0.05;
  ok('边界内侧5cm仍全遮', C.classifyPoint(target, C.buildShadows(stA, sp)) === 'box');
  ok('边界外侧5cm已见光', C.classifyPoint(target, C.buildShadows(stB, sp)) !== 'box');
  // 时间线对同一布局确定:连算两次完全相等
  const t1 = JSON.stringify(C.dayTimeline(st, 30, C.dayOfYear(2026, 6, 22), 5));
  const t2 = JSON.stringify(C.dayTimeline(st, 30, C.dayOfYear(2026, 6, 22), 5));
  ok('遮挡条两次计算字节级一致', t1 === t2);
}

console.log('== 15. 重置按钮可恢复默认布局 ==');
{
  const before = elements.altVal.textContent;
  elements.resetBtn.listeners.click({});
  ok('重置后仍正常渲染', elements.altVal.textContent === before);
  ok('重置后仍是两个测点', (elements.pointStatus.innerHTML.match(/chip/g) || []).length === 2);
}

console.log('== 16. 真实拖拽链路:mousedown→mousedrag 移动测点与观测箱 ==');
{
  const objLayer = layers[2];
  const pointGroup = objLayer.children.find(function (c) { return c.data && c.data.kind === 'point' && c.data.id === 'p1'; });
  const boxGrp = objLayer.children.find(function (c) { return c.data && c.data.kind === 'box'; });
  ok('测点组已挂到 objectLayer', !!pointGroup);
  ok('箱体组已挂到 objectLayer(图元 addChild 进组)', !!boxGrp && boxGrp.children.length >= 5);

  const getState = sandbox.window.__metSim.getState;
  // 模拟点中测点组的子图元,事件处理沿 parent 回溯到组
  nextHit = { item: pointGroup.children[0] };
  viewHandlers.mousedown({ point: { x: 100, y: 100 } });
  viewHandlers.mousedrag({ point: { x: 300, y: 300 } });
  viewHandlers.mouseup({});
  nextHit = null;
  const p1 = getState().points.filter(function (p) { return p.id === 'p1'; })[0];
  const expectX = (300 - 18) / 25, expectY = 26 - (300 - 18) / 25;
  ok('测点 p1 精确跟随到拖放点',
    Math.abs(p1.x - expectX) < 1e-9 && Math.abs(p1.y - expectY) < 1e-9,
    { got: [p1.x, p1.y], expect: [expectX, expectY] });

  // 拖箱体
  nextHit = { item: boxGrp.children[0] };
  viewHandlers.mousedown({ point: { x: 200, y: 200 } });
  viewHandlers.mousedrag({ point: { x: 400, y: 250 } });
  viewHandlers.mouseup({});
  nextHit = null;
  const bx = getState().box;
  const ex = (400 - 18) / 25, ey = 26 - (250 - 18) / 25;
  ok('观测箱精确跟随到拖放点',
    Math.abs(bx.x - ex) < 1e-9 && Math.abs(bx.y - ey) < 1e-9,
    { got: [bx.x, bx.y], expect: [ex, ey] });
  elements.resetBtn.listeners.click({});
  ok('重置后箱体回到默认坐标', getState().box.x === C.defaultState().box.x);
}

console.log('== 17. 微调按钮:5cm 步进改变箱体并重算 ==');
{
  const getState = sandbox.window.__metSim.getState;
  const x0 = getState().box.x;
  const handler = elements.nudge.listeners.click;
  handler({ target: { closest: function () { return { dataset: { dx: '1', dy: '0', step: '0.05' } }; } } });
  ok('东向微调恰好移动 5cm', Math.abs(getState().box.x - (x0 + 0.05)) < 1e-12, getState().box.x);
  handler({ target: { closest: function () { return { dataset: { dx: '0', dy: '-1', step: '0.05' } }; } } });
  ok('南向微调 y 减 5cm', Math.abs(getState().box.y - (C.defaultState().box.y - 0.05)) < 1e-12, getState().box.y);
  elements.resetBtn.listeners.click({});
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
