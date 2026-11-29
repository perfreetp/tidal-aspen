// 成果布局图导出（功能点 9）：A3 横版，图框 + 图名 + 图例 + 指北针 + 比例尺 + 签栏
import paper from 'paper'
import { LEVELS, COLORS, resistanceColor, resistanceLabel } from '../lib/constants.js'
import { bufferPolygon } from '../lib/geometry.js'

const A3_W = 1684 // A3 横版 150dpi
const A3_H = 1191
const MARGIN = 46

function ringPath(scope, ring, opt) {
  return new scope.Path({
    closed: true,
    insert: true,
    segments: ring.map((p) => [p.x, p.y]),
    ...opt
  })
}

function polylinePath(scope, pts, opt) {
  return new scope.Path({
    insert: true,
    segments: pts.map((p) => [p.x, p.y]),
    ...opt
  })
}

/**
 * 在独立离屏 PaperScope 中绘制整版成果图
 * @param mode 'png' | 'svg'
 */
export function exportLayout(scenario, engine, mode, meta) {
  const scope = new paper.PaperScope()
  const canvas = document.createElement('canvas')
  canvas.width = A3_W
  canvas.height = A3_H
  scope.setup(canvas)

  try {
    drawLayout(scope, scenario, engine, meta || {})
    scope.view.update()
    if (mode === 'svg') {
      const svg = scope.project.exportSVG({ asString: true })
      return svg
    }
    return canvas.toDataURL('image/png')
  } finally {
    scope.project.clear()
  }
}

function drawLayout(scope, scenario, engine, meta) {
  const s = scenario
  const project = scope.project

  // 图纸外框
  new scope.Path.Rectangle({
    point: [MARGIN - 18, MARGIN - 18],
    size: [A3_W - 2 * MARGIN + 36, A3_H - 2 * MARGIN + 36],
    strokeColor: '#222',
    strokeWidth: 2.2
  })

  // ---- 计算地图窗口（左侧大图，右侧图例栏） ----
  const panelW = 330
  const mapX = MARGIN
  const mapY = MARGIN + 56
  const mapW = A3_W - 2 * MARGIN - panelW
  const mapH = A3_H - 2 * MARGIN - 150
  const bb = engine.boundaryPath.bounds.expand(40)
  const scale = Math.min(mapW / bb.width, mapH / bb.height)
  const mapWw = bb.width * scale
  const mapHh = bb.height * scale
  const ox = mapX + (mapW - mapWw) / 2 - bb.left * scale
  const oy = mapY + (mapH - mapHh) / 2 + bb.bottom * scale
  const tx = (x) => ox + x * scale
  const ty = (y) => oy - y * scale
  const T = (ring) => ring.map((p) => new paper.Point(tx(p.x), ty(p.y)))

  // 图廓
  new scope.Path.Rectangle({
    point: [mapX, mapY],
    size: [mapW, mapH],
    strokeColor: '#444',
    strokeWidth: 1.4,
    fillColor: COLORS.background
  })

  project.activeLayer.name = 'map'

  // 保护地边界
  ringPath(scope, T(s.boundary), {
    fillColor: COLORS.boundaryFill,
    strokeColor: COLORS.boundary,
    strokeWidth: 2
  })
  scope.project.activeLayer.lastChild.fillColor.alpha = 0.2

  // 斑块
  for (const p of s.patches) {
    ringPath(scope, T(p.ring), {
      fillColor: COLORS.patchFill,
      strokeColor: COLORS.patch,
      strokeWidth: 1.2
    })
    scope.project.activeLayer.lastChild.fillColor.alpha = 0.5
  }

  // 道路
  for (const r of s.roads) {
    ringPath(scope, T(bufferPolygon(r.points, r.width / 2, 8)), {
      fillColor: COLORS.road,
      strokeColor: '#263238',
      strokeWidth: 0.8
    })
    scope.project.activeLayer.lastChild.fillColor.alpha = 0.6
  }

  // 缓冲区（用引擎当前已裁结果，保证手裁成果出图）
  engine.bandItems.forEach(({ item, cfg }) => {
    exportItem(scope, item, T, {
      fillColor: cfg.fill,
      strokeColor: cfg.color,
      strokeWidth: 1.6
    }, engine.showResistance ? 0.18 : 0.4)
  })

  // 越界红
  for (const op of engine.outsidePieces || []) {
    exportItem(scope, op.item, T, {
      fillColor: COLORS.outside,
      strokeColor: COLORS.outside,
      strokeWidth: 1.2
    }, 0.45)
  }

  // 阻力栅格（仅开启时）
  if (engine.showResistance) {
    const resLayer = engine.layers.resistance
    resLayer.children.forEach((group) => {
      group.children?.forEach((cell) => {
        if (cell.className === 'Path' && cell.resistance !== undefined) {
          const b = cell.bounds
          new scope.Path.Rectangle({
            point: [tx(b.left), ty(b.top)],
            size: [b.width * scale, b.height * scale],
            fillColor: resistanceColor(cell.resistance),
            strokeColor: 'rgba(255,255,255,0.4)',
            strokeWidth: 0.3
          })
        }
      })
    })
  }

  // 廊道中线
  polylinePath(scope, T(s.corridor), {
    strokeColor: COLORS.corridor,
    strokeWidth: 2.4
  })

  // 手裁标记
  for (const c of s.clips) {
    ringPath(scope, T(c.poly), {
      fillColor: COLORS.cut,
      strokeColor: COLORS.cut,
      strokeWidth: 1,
      dashArray: [4, 3]
    })
    scope.project.activeLayer.lastChild.fillColor.alpha = 0.1
  }

  // 踏脚石
  for (const st of s.stones) {
    new scope.Path.Circle({
      center: [tx(st.x), ty(st.y)],
      radius: Math.max(4, st.radius * scale * 0.6),
      fillColor: COLORS.stone,
      strokeColor: '#fff',
      strokeWidth: 0.8
    })
  }

  // ---- 图名 ----
  new scope.PointText({
    point: [mapX, MARGIN + 12],
    content: meta.title || '生态廊道多级缓冲区分析成果图',
    fontSize: 24,
    fontWeight: 'bold',
    fillColor: '#1b1b1b'
  })
  new scope.PointText({
    point: [A3_W - MARGIN, MARGIN + 14],
    content: `场景种子 ${s.seed}｜指纹 ${meta.fingerprint || '—'}`,
    fontSize: 11,
    fillColor: '#555',
    justification: 'right'
  })

  // ---- 右侧图例栏 ----
  const lx = mapX + mapW + 26
  let ly = mapY + 8
  new scope.PointText({ point: [lx, ly], content: '图  例', fontSize: 16, fontWeight: 'bold', fillColor: '#222' })
  ly += 26
  const legendRow = (color, label, alpha = 0.45, stroke = color) => {
    new scope.Path.Rectangle({ point: [lx, ly - 11], size: [26, 16], fillColor: color, strokeColor: stroke, strokeWidth: 1 })
    scope.project.activeLayer.lastChild.fillColor.alpha = alpha
    new scope.PointText({ point: [lx + 34, ly + 2], content: label, fontSize: 12, fillColor: '#222' })
    ly += 26
  }
  LEVELS.forEach((lv, i) => legendRow(lv.fill, `${lv.name}（0–${s.widths[i]}m）`))
  legendRow(COLORS.patchFill, '栖息地斑块', 0.5, COLORS.patch)
  legendRow(COLORS.road, '道路', 0.6)
  legendRow(COLORS.boundaryFill, '保护地边界', 0.2, COLORS.boundary)
  legendRow(COLORS.stone, '踏脚石节点', 0.85)
  legendRow(COLORS.overlap, '叠压高亮区')
  legendRow(COLORS.outside, '越界段（待裁剪）')
  legendRow(COLORS.cut, '手裁范围', 0.15)

  if (engine.showResistance) {
    ly += 8
    new scope.PointText({ point: [lx, ly], content: '阻力分级', fontSize: 13, fontWeight: 'bold', fillColor: '#222' })
    ly += 18
    for (let i = 0; i < 5; i++) {
      const v = i / 4 + 0.05
      legendRow(resistanceColor(Math.min(1, v)), resistanceLabel(i / 4), 0.9)
    }
  }

  // 踏脚石分级表
  ly += 10
  new scope.PointText({ point: [lx, ly], content: '踏脚石缓冲级归属', fontSize: 13, fontWeight: 'bold', fillColor: '#222' })
  ly += 20
  for (const st of (engine.stoneInfo || [])) {
    const tag = st.inside ? LEVELS[st.level].name : '缓冲外'
    new scope.PointText({
      point: [lx, ly],
      content: `${st.name}：${st.dist}m → ${tag}`,
      fontSize: 10.5,
      fillColor: '#333'
    })
    ly += 16
  }

  // ---- 指北针 ----
  const nx = A3_W - MARGIN - 70
  const ny = mapY + 46
  new scope.Path.Star({
    center: [nx, ny + 26],
    points: 4,
    radius1: 26,
    radius2: 8,
    fillColor: '#222'
  }).rotate(45)
  new scope.PointText({ point: [nx, ny - 8], content: 'N', fontSize: 16, fontWeight: 'bold', justification: 'center', fillColor: '#222' })

  // ---- 比例尺（按真实米数取整刻度；坐标单位为米，A3 出图按 150dpi 像素） ----
  const PX_PER_METER_ON_PAPER = 150 / 0.0254 // 150dpi 下每米对应的像素数
  const sbX = mapX + 30
  const sbY = mapY + mapH - 28
  const targetPx = 160
  const meters = niceMeters(targetPx / scale)
  const segPx = meters * scale
  const segs = 4
  for (let i = 0; i < segs; i++) {
    new scope.Path.Rectangle({
      point: [sbX + (segPx / segs) * i, sbY],
      size: [segPx / segs, 9],
      fillColor: i % 2 ? '#fff' : '#222',
      strokeColor: '#222',
      strokeWidth: 0.8
    })
  }
  new scope.PointText({ point: [sbX, sbY + 24], content: '0', fontSize: 10, fillColor: '#222' })
  new scope.PointText({
    point: [sbX + segPx, sbY + 24],
    content: `${meters} m`,
    fontSize: 10,
    fillColor: '#222'
  })
  // 纸面比例尺 = 纸上 1m 像素 / (1m 实地对应的像素)
  const paperRatio = PX_PER_METER_ON_PAPER / scale

  // ---- 底部签栏 ----
  const tbY = A3_H - MARGIN - 86
  const rows = [
    ['项目名称', meta.project || '生态廊道修复工程', '图号', meta.drawingNo || 'EC-BUF-01'],
    ['缓冲参数', `${s.widths.join(' / ')} m（一/二/三级）`, '比例尺', `1:${Math.round(paperRatio)}`],
    ['叠压冲突', `${(engine.conflicts || []).length} 条`, '手裁段', `${s.clips.length} 处`],
    ['设计单位', meta.designer || '（施工设计单位填写）', '出图日期', meta.date || new Date().toISOString().slice(0, 10)]
  ]
  const colW = [110, mapW + panelW - 330, 110, 220]
  let y = tbY
  for (const row of rows) {
    let x = MARGIN
    row.forEach((cell, i) => {
      new scope.Path.Rectangle({ point: [x, y], size: [colW[i], 28], strokeColor: '#666', strokeWidth: 0.9 })
      new scope.PointText({
        point: [x + 8, y + 18],
        content: cell,
        fontSize: i % 2 === 0 ? 11 : 11.5,
        fontWeight: i % 2 === 0 ? 'bold' : 'normal',
        fillColor: '#222'
      })
      x += colW[i]
    })
    y += 28
  }
}

/** 把引擎中的 Path / CompoundPath 按坐标变换重绘到导出作用域 */
function exportItem(scope, item, T, opt, alpha) {
  const draw = (segments, closed) => {
    const p = new scope.Path({
      closed,
      segments: segments.map((seg) => {
        const t = T([seg.point])[0]
        return [t.x, t.y]
      }),
      ...opt
    })
    p.fillColor.alpha = alpha
    return p
  }
  if (item.className === 'CompoundPath') {
    for (const child of item.children) draw(child.segments, true)
  } else {
    draw(item.segments, true)
  }
}

function niceMeters(raw) {
  const cand = [10, 20, 25, 50, 100, 200, 250, 500, 1000]
  return cand.reduce((best, v) => (Math.abs(v - raw) < Math.abs(best - raw) ? v : best), cand[0])
}

export function downloadDataUrl(url, filename) {
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
}

export function downloadText(text, filename, mime = 'image/svg+xml') {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  downloadDataUrl(url, filename)
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}
