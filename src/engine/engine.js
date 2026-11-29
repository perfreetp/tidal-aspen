// Paper.js 渲染引擎：缓冲区分级、手裁、越界/叠压核查、阻力分段、踏脚石分级、交互
import paper from 'paper'
import { bufferPolygon, distToPolyline, pointInPolygon, blobPolygon } from '../lib/geometry.js'
import { makeResistanceField } from '../lib/random.js'
import { LEVELS, COLORS, SAMPLE_STEP, resistanceColor, resistanceLabel } from '../lib/constants.js'

let uid = 0
const nextId = (p) => `${p}-${Date.now().toString(36)}-${uid++}`

function toPaperPath(ring, closed = true) {
  return new paper.Path({
    closed,
    insert: false,
    segments: ring.map((p) => [p.x, p.y])
  })
}

/** 布尔运算安全包装：失败时返回 minuend 的副本，保证渲染不中断 */
function safeBool(a, b, op) {
  try {
    const A = a.clone({ insert: false })
    const B = b.clone({ insert: false })
    const r = A[op](B, { insert: false })
    B.remove?.()
    if (r) return r
    A.remove?.()
    return null
  } catch (e) {
    console.warn('boolean op failed:', op, e)
    return null
  }
}

function itemArea(item) {
  if (!item) return 0
  try {
    return Math.abs(item.area || 0)
  } catch {
    return 0
  }
}

export class CorridorEngine {
  constructor(canvas, scenario, emit) {
    this.canvas = canvas
    this.scenario = scenario
    this.emit = emit || (() => {})
    this.tool = 'select'
    this.showResistance = false
    this.flashTimer = null
    this.pieceMap = new Map()
    this.heavyTimer = null
    this.rafId = null
    this.dragHandle = -1

    paper.setup(canvas)
    this.scope = paper
    this._buildLayers()
    this._bindEvents()
    this.loadScenario(scenario)
  }

  _buildLayers() {
    const names = [
      'base', 'boundary', 'patch', 'resistance', 'band', 'road',
      'corridor', 'stone', 'clip', 'overlap', 'handle'
    ]
    this.layers = {}
    for (const n of names) {
      this.layers[n] = new paper.Layer()
      this.layers[n].name = n
    }
  }

  loadScenario(scenario) {
    this.scenario = scenario
    this.field = makeResistanceField(scenario.seed)
    for (const k of Object.keys(this.layers)) this.layers[k].removeChildren()
    this.pieceMap.clear()
    this._drawStatic()
    this.fitView()
    this.rebuildLight()
    this.scheduleHeavy()
  }

  // ---------- 静态底图：边界 / 斑块 / 道路 ----------
  _drawStatic() {
    const s = this.scenario
    this.layers.boundary.removeChildren()
    const bp = toPaperPath(s.boundary)
    bp.fillColor = COLORS.boundaryFill
    bp.fillColor.alpha = 0.18
    bp.strokeColor = COLORS.boundary
    bp.strokeWidth = 2.5
    bp.name = '保护地边界'
    this.layers.boundary.addChild(bp)
    this.boundaryPath = bp

    this.layers.patch.removeChildren()
    this.patchPaths = []
    for (const p of s.patches) {
      const path = toPaperPath(p.ring)
      path.fillColor = COLORS.patchFill
      path.fillColor.alpha = 0.45
      path.strokeColor = COLORS.patch
      path.strokeWidth = 1.6
      path.name = p.name
      this.layers.patch.addChild(path)
      this.patchPaths.push({ data: p, path })
    }

    this.layers.road.removeChildren()
    this.roadPaths = []
    for (const r of s.roads) {
      const ring = bufferPolygon(r.points, r.width / 2, SAMPLE_STEP)
      const path = toPaperPath(ring)
      path.fillColor = COLORS.road
      path.fillColor.alpha = 0.55
      path.strokeColor = '#263238'
      path.strokeWidth = 1
      path.name = r.name
      const line = new paper.Path({
        segments: r.points.map((p) => [p.x, p.y]),
        strokeColor: '#eceff1',
        strokeWidth: 1,
        dashArray: [6, 4],
        insert: false
      })
      this.layers.road.addChildren([path, line])
      this.roadPaths.push({ data: r, path })
    }
  }

  // ---------- 缓冲区重建（轻量：缓冲/越界/阻力/踏脚石，滑杆拖动时 rAF 合并） ----------
  rebuildLight() {
    const s = this.scenario
    this.layers.band.removeChildren()
    this.layers.overlap.removeChildren()
    this.layers.resistance.removeChildren()
    this.layers.clip.removeChildren()
    this.layers.handle.removeChildren()
    this.pieceMap.clear()

    const clipPaths = s.clips.map((c) => toPaperPath(c.poly))
    const buildBuf = (width) => {
      let cur = toPaperPath(bufferPolygon(s.corridor, width, SAMPLE_STEP))
      for (const clip of clipPaths) {
        const r = safeBool(cur, clip, 'subtract')
        if (r) {
          if (cur) cur.remove()
          cur = r
        }
      }
      return cur
    }

    const [w1, w2, w3] = s.widths
    const b1 = buildBuf(w1)
    const b2 = buildBuf(w2)
    const b3 = buildBuf(w3)

    // 逐级套色：内层实填，外环用差集形成环带
    let ring2 = safeBool(b2, b1, 'subtract')
    if (ring2) b2.remove()
    else ring2 = b2
    let ring3 = safeBool(b3, b2, 'subtract')
    if (ring3) b3.remove()
    else ring3 = b3
    const bands = [
      { level: 0, item: b1, cfg: LEVELS[0] },
      { level: 1, item: ring2, cfg: LEVELS[1] },
      { level: 2, item: ring3, cfg: LEVELS[2] }
    ]
    for (const { item, cfg } of bands) {
      item.fillColor = cfg.fill
      item.fillColor.alpha = this.showResistance ? 0.12 : 0.42
      item.strokeColor = cfg.color
      item.strokeWidth = 2
      this.layers.band.addChild(item)
    }
    this.bandItems = bands
    this.unionItem = b3

    // 越界标红（未被手裁、落在保护地边界外的部分）
    const outsidePieces = []
    const outsideAreas = []
    for (const { item, cfg } of bands) {
      const out = safeBool(item, this.boundaryPath, 'subtract')
      const area = itemArea(out)
      outsideAreas.push(area)
      if (out && area > 1) {
        out.fillColor = COLORS.outside
        out.fillColor.alpha = 0.5
        out.strokeColor = COLORS.outside
        out.strokeWidth = 1.5
        out.name = `越界-${cfg.name}`
        this.layers.overlap.addChild(out)
        outsidePieces.push({ level: cfg.key - 1, item: out, area })
      } else if (out) out.remove()
    }
    this.outsidePieces = outsidePieces

    // 手裁范围标记
    for (const c of s.clips) this._drawClipMarker(c)

    // 阻力分段着色（功能点 4）
    if (this.showResistance) this._drawResistance(b3)

    this._drawCorridor()
    this._drawStones()
    this._drawHandles()

    this.stats = {
      bandAreas: bands.map(({ item }) => itemArea(item)),
      outsideAreas,
      clipCount: s.clips.length
    }
    // 已裁面积 = 原始缓冲面积 − 当前实际面积
    this.stats.clippedAreas = s.widths.map((w, i) => {
      const rawPath = toPaperPath(bufferPolygon(s.corridor, w, SAMPLE_STEP))
      const raw = itemArea(rawPath)
      rawPath.remove()
      return Math.max(0, raw - this.stats.bandAreas[i])
    })

    this.emit({
      kind: 'light',
      stats: this.stats,
      stones: this.stoneInfo,
      widths: [...s.widths]
    })
  }

  _drawResistance(union) {
    const s = this.scenario
    const { cellSize, noiseScale, base } = s.resistance
    const bb = union.bounds
    const group = new paper.Group({ insert: false })
    for (let x = Math.floor(bb.left / cellSize) * cellSize; x < bb.right; x += cellSize) {
      for (let y = Math.floor(bb.top / cellSize) * cellSize; y < bb.bottom; y += cellSize) {
        const cx = x + cellSize / 2
        const cy = y + cellSize / 2
        if (!union.contains(new paper.Point(cx, cy))) continue
        const v = Math.min(1, base + this.field(cx, cy, noiseScale) * (1 - base))
        const rect = new paper.Path.Rectangle({
          point: [x, y],
          size: [cellSize, cellSize],
          fillColor: resistanceColor(v),
          strokeColor: COLORS.resistanceStroke,
          strokeWidth: 0.5,
          insert: false
        })
        rect.resistance = v
        group.addChild(rect)
      }
    }
    this.layers.resistance.addChild(group)
  }

  _drawCorridor() {
    this.layers.corridor.removeChildren()
    const line = new paper.Path({
      segments: this.scenario.corridor.map((p) => [p.x, p.y]),
      strokeColor: COLORS.corridor,
      strokeWidth: 3,
      name: '廊道中线'
    })
    this.corridorLine = line
    this.layers.corridor.addChild(line)
  }

  _drawStones() {
    this.layers.stone.removeChildren()
    const s = this.scenario
    this.stoneInfo = []
    for (const st of s.stones) {
      const { dist, cx, cy } = distToPolyline(st.x, st.y, s.corridor)
      let level = -1
      for (let i = 0; i < s.widths.length; i++) {
        if (dist <= s.widths[i]) { level = i; break }
      }
      const inside = level >= 0
      const circle = new paper.Path.Circle({
        center: [st.x, st.y],
        radius: st.radius,
        fillColor: inside ? LEVELS[level].fill : '#90a4ae',
        strokeColor: inside ? LEVELS[level].color : '#546e7a',
        strokeWidth: 1.8,
        insert: false
      })
      circle.fillColor.alpha = 0.8
      const label = new paper.PointText({
        point: [st.x, st.y - st.radius - 6],
        content: `${st.name} ${Math.round(dist)}m`,
        fillColor: '#263238',
        fontSize: 11,
        justification: 'center',
        insert: false
      })
      this.layers.stone.addChildren([circle, label])
      this.stoneInfo.push({ id: st.id, name: st.name, dist: Math.round(dist), level, inside })
    }
  }

  _drawHandles() {
    if (this.tool !== 'select') return
    this.scenario.corridor.forEach((p, i) => {
      const h = new paper.Path.Circle({
        center: [p.x, p.y],
        radius: 6,
        fillColor: i === this.dragHandle ? '#bf360c' : COLORS.corridorHandle,
        strokeColor: '#fff',
        strokeWidth: 1.5,
        insert: false
      })
      h.data = { kind: 'handle', index: i }
      this.layers.handle.addChild(h)
    })
  }

  _drawClipMarker(c) {
    const path = toPaperPath(c.poly)
    path.fillColor = COLORS.cut
    path.fillColor.alpha = 0.12
    path.strokeColor = COLORS.cut
    path.strokeWidth = 1.4
    path.dashArray = [5, 4]
    path.name = '手裁范围'
    const t = new paper.PointText({
      point: [c.at.x, c.at.y - 10],
      content: '裁',
      fillColor: COLORS.cut,
      fontSize: 12,
      fontWeight: 'bold',
      justification: 'center',
      insert: false
    })
    this.layers.clip.addChildren([path, t])
  }

  // ---------- 重量重建：斑块/道路叠压 + 冲突清单（防抖） ----------
  scheduleHeavy() {
    clearTimeout(this.heavyTimer)
    this.heavyTimer = setTimeout(() => this.rebuildHeavy(), 180)
  }

  rebuildHeavy() {
    this.layers.overlap.removeChildren()
    // 先把越界红层画回去
    for (const op of this.outsidePieces || []) this.layers.overlap.addChild(op.item)
    const conflicts = []
    this.pieceMap.clear()

    const addPiece = (item, entry) => {
      item.strokeColor = COLORS.overlap
      item.strokeWidth = 2.5
      item.fillColor = COLORS.overlap
      item.fillColor.alpha = 0.45
      item.name = entry.title
      this.layers.overlap.addChild(item)
      this.pieceMap.set(entry.id, item)
      conflicts.push(entry)
    }

    // 与斑块叠压
    for (const { data, path } of this.patchPaths) {
      this.bandItems.forEach(({ item, cfg }, li) => {
        const inter = safeBool(item, path, 'intersect')
        const area = itemArea(inter)
        if (inter && area > 1) {
          const id = nextId('cf-patch')
          addPiece(inter, {
            id, type: 'patch', level: li, title: `${data.name} × ${cfg.name}`,
            target: data.name, detail: `${data.kind}｜叠压面积 ${Math.round(area)} m²`, area
          })
        } else inter?.remove()
      })
    }

    // 与道路叠压
    for (const { data, path } of this.roadPaths) {
      this.bandItems.forEach(({ item, cfg }, li) => {
        const inter = safeBool(item, path, 'intersect')
        const area = itemArea(inter)
        if (inter && area > 1) {
          const id = nextId('cf-road')
          addPiece(inter, {
            id, type: 'road', level: li, title: `${data.name} × ${cfg.name}`,
            target: data.name, detail: `道路宽 ${data.width}m｜叠压面积 ${Math.round(area)} m²`, area
          })
        } else inter?.remove()
      })
    }

    // 越界冲突
    for (const op of this.outsidePieces || []) {
      const id = nextId('cf-out')
      this.pieceMap.set(id, op.item)
      op.item.name = `越界-${LEVELS[op.level].name}`
      conflicts.push({
        id, type: 'outside', level: op.level,
        title: `${LEVELS[op.level].name}越出保护地边界`,
        target: '保护地边界', detail: `越界面积 ${Math.round(op.area)} m²（可沿边界裁掉）`, area: op.area
      })
    }

    conflicts.sort((a, b) => b.area - a.area)
    this.conflicts = conflicts
    this.emit({ kind: 'heavy', conflicts })
  }

  // ---------- 公共状态变更 ----------
  requestLight() {
    if (this.rafId != null) cancelAnimationFrame(this.rafId)
    // rAF 合并连续输入；setTimeout 兜底，保证无头/后台标签页等 rAF 不刷新的环境也能重建
    this.rafId = requestAnimationFrame(() => this._runLight())
    clearTimeout(this.rafFallback)
    this.rafFallback = setTimeout(() => {
      if (this.rafId != null) {
        cancelAnimationFrame(this.rafId)
        this.rafId = null
        this._runLight()
      }
    }, 60)
  }

  _runLight() {
    this.rafId = null
    this.rebuildLight()
    this.scheduleHeavy()
  }

  setWidths(widths) {
    // 引擎层同样保证 一级 ≤ 二级 ≤ 三级 的依赖约束
    const w = widths.map((v) => Math.round(v))
    for (let i = 1; i < w.length; i++) w[i] = Math.max(w[i], w[i - 1])
    this.scenario.widths = w
    this.requestLight()
  }

  setShowResistance(on) {
    this.showResistance = on
    this.layers.resistance.visible = on
    this.requestLight()
  }

  setLayerVisible(key, on) {
    if (this.layers[key]) this.layers[key].visible = on
  }

  // 手裁：在点击处生成裁剪多边形并记录（随场景持久化，改中线后保留 —— 功能点 5）
  addClipAt(point) {
    const radius = Math.max(this.scenario.widths[2] * 1.15, 40)
    const rng = mulberryLocal(point.x, point.y)
    const poly = blobPolygon(point.x, point.y, radius, radius, 14, rng, 0.08)
    const clip = { id: nextId('clip'), at: { x: point.x, y: point.y }, poly }
    this.scenario.clips.push(clip)
    this.requestLight()
    return clip
  }

  /** 沿保护地边界自动裁掉全部越界段（功能点 3） */
  clipAllOutside() {
    let n = 0
    for (const op of [...(this.outsidePieces || [])]) {
      const ring = itemToRings(op.item)
      for (const poly of ring) {
        if (poly.length >= 3) {
          this.scenario.clips.push({
            id: nextId('clip'),
            at: { x: op.item.bounds.center.x, y: op.item.bounds.center.y },
            poly
          })
          n++
        }
      }
    }
    if (n) this.requestLight()
    return n
  }

  undoLastClip() {
    if (!this.scenario.clips.length) return false
    this.scenario.clips.pop()
    this.requestLight()
    return true
  }

  clearClips() {
    if (!this.scenario.clips.length) return false
    this.scenario.clips = []
    this.requestLight()
    return true
  }

  // ---------- 冲突定位（功能点 8） ----------
  locate(id) {
    const item = this.pieceMap.get(id)
    if (!item) return
    this.scope.view.center = item.bounds.center
    clearInterval(this.flashTimer)
    let n = 0
    const flashColor = new paper.Color('#ff1744')
    const oldStroke = item.strokeColor ? item.strokeColor.clone() : null
    this.flashTimer = setInterval(() => {
      n++
      item.strokeWidth = n % 2 ? 6 : 2.5
      item.strokeColor = n % 2 ? flashColor : oldStroke || new paper.Color(COLORS.overlap)
      if (n > 5) {
        clearInterval(this.flashTimer)
        item.strokeWidth = 2.5
        if (oldStroke) item.strokeColor = oldStroke
      }
    }, 220)
  }

  // ---------- 视图 ----------
  fitView() {
    const cw = this.canvas.clientWidth
    const ch = this.canvas.clientHeight
    if (!cw || !ch) {
      this._needFit = true
      return
    }
    this._needFit = false
    const bb = this.boundaryPath.bounds.expand(60)
    const v = this.scope.view
    v.center = bb.center
    const scale = Math.min(cw / bb.width, ch / bb.height) * 0.95
    if (Number.isFinite(scale) && scale > 0) v.zoom = scale
  }

  resize() {
    const cw = this.canvas.clientWidth
    const ch = this.canvas.clientHeight
    if (!cw || !ch) return
    this.scope.view.viewSize = new paper.Size(cw, ch)
    if (this._needFit) this.fitView()
  }

  // ---------- 交互事件 ----------
  _bindEvents() {
    const tool = new paper.Tool()
    this.paperTool = tool
    let panStart = null

    tool.on('mousedown', (e) => {
      if (this.tool === 'pan') {
        panStart = e.point
        return
      }
      if (this.tool === 'cut') {
        this.addClipAt(e.point)
        return
      }
      const hit = this.scope.project.hitTest(e.point, { tolerance: 8 })
      if (hit && hit.item?.data?.kind === 'handle') {
        this.dragHandle = hit.item.data.index
      }
    })

    tool.on('mousedrag', (e) => {
      if (this.tool === 'pan' && panStart) {
        this.scope.view.scrollBy(e.delta)
        return
      }
      if (this.dragHandle >= 0) {
        const p = e.point
        this.scenario.corridor[this.dragHandle] = {
          x: Math.round(p.x * 10) / 10,
          y: Math.round(p.y * 10) / 10
        }
        this.requestLight() // 改中线 -> 缓冲自动重生成（功能点 5）
      }
    })

    tool.on('mouseup', () => {
      if (this.dragHandle >= 0) {
        this.dragHandle = -1
        this.scheduleHeavy()
      }
      panStart = null
    })

    tool.on('mousedoubleclick', (e) => {
      if (this.tool !== 'select') return
      const hit = this.scope.project.hitTest(e.point, { tolerance: 8 })
      if (hit && hit.item?.data?.kind === 'handle') {
        const i = hit.item.data.index
        if (this.scenario.corridor.length > 2) {
          this.scenario.corridor.splice(i, 1)
          this.requestLight()
        }
        return
      }
      // 双击中线空白处：插入控制点
      const r = distToPolyline(e.point.x, e.point.y, this.scenario.corridor)
      this.scenario.corridor.splice(r.seg + 1, 0, {
        x: Math.round(r.cx * 10) / 10,
        y: Math.round(r.cy * 10) / 10
      })
      this.requestLight()
    })

    this._wheelHandler = (e) => {
      e.preventDefault()
      const v = this.scope.view
      const before = v.viewToProject(new paper.Point(e.offsetX, e.offsetY))
      v.zoom *= e.deltaY < 0 ? 1.12 : 1 / 1.12
      const after = v.viewToProject(new paper.Point(e.offsetX, e.offsetY))
      v.scrollBy(after.subtract(before))
    }
    this.canvas.addEventListener('wheel', this._wheelHandler, { passive: false })
  }

  setTool(t) {
    this.tool = t
    this.canvas.style.cursor = t === 'pan' ? 'grab' : t === 'cut' ? 'crosshair' : 'default'
    this.requestLight()
  }

  dispose() {
    clearTimeout(this.heavyTimer)
    clearTimeout(this.rafFallback)
    if (this.rafId != null) cancelAnimationFrame(this.rafId)
    clearInterval(this.flashTimer)
    this.canvas.removeEventListener('wheel', this._wheelHandler)
    this.paperTool?.remove()
    this.scope.project.clear()
  }
}

// 局部确定性随机（裁剪形状可复现）
function mulberryLocal(x, y) {
  let a = (Math.round(x * 10) * 73856093) ^ (Math.round(y * 10) * 19349663)
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Paper 布尔结果（Path/CompoundPath）-> 普通坐标环数组 */
function itemToRings(item) {
  const rings = []
  if (item.className === 'CompoundPath') {
    for (const child of item.children) {
      rings.push(child.segments.map((s) => ({ x: s.point.x, y: s.point.y })))
    }
  } else if (item.segments) {
    rings.push(item.segments.map((s) => ({ x: s.point.x, y: s.point.y })))
  }
  return rings.filter((r) => r.length >= 3)
}

export { resistanceLabel, pointInPolygon }
