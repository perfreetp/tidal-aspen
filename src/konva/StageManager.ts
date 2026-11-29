import Konva from 'konva';
import type { LayerId, Pt, EraseStroke } from '../types';
import { WORLD_W, WORLD_H } from '../data/mockData';
import { sampleData } from '../data/sampleData';
import {
  BUFFER_SCHEMES,
  CORRIDOR_SCHEMES,
  DISTURBANCE_SCHEMES,
  RESISTANCE_SCHEMES,
  blendToCss,
  getScheme,
} from '../data/schemes';
import { store } from '../store/reviewStore';

interface Viewport {
  scale: number;
  x: number;
  y: number;
  rotationDeg: number;
}

/** hex 色标插值 */
function rampColor(stops: string[], t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const seg = clamped * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(seg));
  const f = seg - i;
  const a = hexToRgb(stops[i]);
  const b = hexToRgb(stops[i + 1]);
  const r = Math.round(a[0] + (b[0] - a[0]) * f);
  const g = Math.round(a[1] + (b[1] - a[1]) * f);
  const bl = Math.round(a[2] + (b[2] - a[2]) * f);
  return `rgb(${r},${g},${bl})`;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [
    parseInt(h.slice(0, 2), 16),
    parseInt(h.slice(2, 4), 16),
    parseInt(h.slice(4, 6), 16),
  ];
}

const LAYER_CANVAS: LayerId[] = ['resistance', 'disturbance', 'buffer', 'corridor'];

export class StageManager {
  private container: HTMLDivElement;
  private stage: Konva.Stage;
  private layers: Record<LayerId, Konva.Layer>;
  private groups: Record<LayerId, Konva.Group>;
  private overlayLayer: Konva.Layer;
  private overlayGroup: Konva.Group;
  private cursorLayer: Konva.Layer;
  private brushCursor: Konva.Circle;
  private selectionLine: Konva.Line;
  private bufferCanvas: HTMLCanvasElement;
  private bufferImage: Konva.Image;
  private resistanceImage: Konva.Image | null = null;
  private viewport: Viewport = { scale: 1, x: 0, y: 0, rotationDeg: 0 };
  private rafQueued = false;
  private activeStroke: EraseStroke | null = null;
  private strokeSeq = 0;
  private selectPoints: Pt[] = [];
  private panStart: { px: number; py: number; vx: number; vy: number } | null = null;
  private resizeObserver: ResizeObserver;
  private tweenToken = 0;
  private destroyed = false;

  constructor(
    container: HTMLDivElement,
    private callbacks: {
      onEraseStroke: (stroke: EraseStroke) => void;
      onSelectionComplete: (polygon: Pt[]) => void;
    },
  ) {
    this.container = container;
    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;
    this.stage = new Konva.Stage({ container, width, height });

    // 背景层（世界范围底板，保证 multiply 等混合有干净底色）
    const bgLayer = new Konva.Layer({ listening: false });
    bgLayer.add(
      new Konva.Rect({
        x: 0,
        y: 0,
        width: WORLD_W,
        height: WORLD_H,
        fill: '#eef1f4',
        stroke: '#c8d0da',
        strokeWidth: 1,
      }),
    );
    this.stage.add(bgLayer);

    this.layers = {} as Record<LayerId, Konva.Layer>;
    this.groups = {} as Record<LayerId, Konva.Group>;
    for (const id of LAYER_CANVAS) {
      const layer = new Konva.Layer();
      const group = new Konva.Group();
      layer.add(group);
      this.stage.add(layer);
      this.layers[id] = layer;
      this.groups[id] = group;
    }

    this.overlayLayer = new Konva.Layer();
    this.overlayGroup = new Konva.Group();
    this.overlayLayer.add(this.overlayGroup);
    this.stage.add(this.overlayLayer);

    this.cursorLayer = new Konva.Layer({ listening: false });
    this.brushCursor = new Konva.Circle({
      visible: false,
      stroke: '#1f6feb',
      strokeWidth: 1.5,
      dash: [4, 3],
      fill: 'rgba(31,111,235,0.12)',
    });
    this.cursorLayer.add(this.brushCursor);
    this.stage.add(this.cursorLayer);

    this.selectionLine = new Konva.Line({
      visible: false,
      stroke: '#1f6feb',
      strokeWidth: 1.5,
      dash: [6, 4],
      fill: 'rgba(31,111,235,0.08)',
      closed: true,
    });
    this.overlayGroup.add(this.selectionLine);

    this.bufferCanvas = document.createElement('canvas');
    this.bufferCanvas.width = WORLD_W;
    this.bufferCanvas.height = WORLD_H;
    this.bufferImage = new Konva.Image({
      image: this.bufferCanvas,
      x: 0,
      y: 0,
      width: WORLD_W,
      height: WORLD_H,
    });
    this.groups.buffer.add(this.bufferImage);

    this.buildResistanceLayer();
    this.buildDisturbanceLayer();
    this.buildCorridorLayer();
    this.buildSettlementMarkers();
    this.bindEvents();
    this.fitView();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  /* ---------------- 图层构建 ---------------- */

  private buildResistanceLayer(): void {
    const { grid } = sampleData;
    const canvas = document.createElement('canvas');
    canvas.width = grid.cols;
    canvas.height = grid.rows;
    this.resistanceImage = new Konva.Image({
      image: canvas,
      x: grid.originX,
      y: grid.originY,
      width: grid.cols * grid.cell,
      height: grid.rows * grid.cell,
      imageSmoothingEnabled: false,
    });
    this.groups.resistance.add(this.resistanceImage);
    // 实际着色交给 refreshResistanceCanvas（配色可切换）
    this.refreshResistanceCanvas(canvas, RESISTANCE_SCHEMES[0].stops);
  }

  private refreshResistanceCanvas(canvas: HTMLCanvasElement, stops: string[]): void {
    const { grid } = sampleData;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(grid.cols, grid.rows);
    for (let i = 0; i < grid.values.length; i++) {
      const [r, g, b] = hexToRgb(rampColor(stops, grid.values[i]));
      img.data[i * 4] = r;
      img.data[i * 4 + 1] = g;
      img.data[i * 4 + 2] = b;
      img.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }

  private buildDisturbanceLayer(): void {
    const scheme = DISTURBANCE_SCHEMES[0];
    for (const d of sampleData.disturbances) {
      if (d.line) {
        this.groups.disturbance.add(
          new Konva.Line({
            points: d.line.flatMap((p) => [p.x, p.y]),
            stroke: scheme.color,
            strokeWidth: 3,
            lineJoin: 'round',
            lineCap: 'round',
          }),
        );
      } else if (d.center && d.radius != null) {
        this.groups.disturbance.add(
          new Konva.Circle({
            x: d.center.x,
            y: d.center.y,
            radius: d.radius,
            fill: scheme.color,
            opacity: 0.28,
            stroke: scheme.color,
            strokeWidth: 1.5,
          }),
        );
      }
      const anchor = d.line ? d.line[Math.floor(d.line.length / 2)] : d.center;
      if (anchor) {
        this.groups.disturbance.add(
          new Konva.Text({
            x: anchor.x + 6,
            y: anchor.y - 8,
            text: d.name,
            fontSize: 12,
            fontStyle: 'bold',
            fill: '#33384a',
            stroke: '#ffffff',
            strokeWidth: 2,
          }),
        );
      }
    }
  }

  private buildCorridorLayer(): void {
    const scheme = CORRIDOR_SCHEMES[0];
    for (const c of sampleData.corridors) {
      this.groups.corridor.add(
        new Konva.Line({
          name: `corridor-line-${c.id}`,
          points: c.points.flatMap((p) => [p.x, p.y]),
          stroke: scheme.color,
          strokeWidth: scheme.width,
          lineJoin: 'round',
          lineCap: 'round',
        }),
      );
      const mid = c.points[Math.floor(c.points.length / 2)];
      this.groups.corridor.add(
        new Konva.Text({
          name: `corridor-label-${c.id}`,
          x: mid.x + 8,
          y: mid.y - 18,
          text: c.name,
          fontSize: 13,
          fontStyle: 'bold',
          fill: scheme.color,
          stroke: '#ffffff',
          strokeWidth: 2.5,
        }),
      );
      for (const cf of c.conflicts) {
        const isHigh = cf.type === 'high-resistance';
        this.groups.corridor.add(
          new Konva.Line({
            points: cf.points.flatMap((p) => [p.x, p.y]),
            stroke: isHigh ? '#d7191c' : '#f08c00',
            strokeWidth: scheme.width + 2.5,
            lineJoin: 'round',
            lineCap: 'round',
            dash: isHigh ? [12, 7] : [5, 5],
            opacity: 0.95,
          }),
        );
      }
      const start = c.points[0];
      const end = c.points[c.points.length - 1];
      for (const p of [start, end]) {
        this.groups.corridor.add(
          new Konva.Circle({ x: p.x, y: p.y, radius: 5, fill: scheme.color, stroke: '#fff', strokeWidth: 1.5 }),
        );
      }
    }
  }

  /** 居民点参照标记（虚线圆 + 名称），位于叠加层，不受数据图层开关影响 */
  private buildSettlementMarkers(): void {
    for (const s of sampleData.settlements) {
      const g = new Konva.Group({ name: `settlement-${s.id}` });
      g.add(
        new Konva.Circle({
          x: s.center.x,
          y: s.center.y,
          radius: s.radius,
          stroke: '#5b3fa8',
          strokeWidth: 1.5,
          dash: [6, 4],
          fill: 'rgba(91,63,168,0.08)',
        }),
      );
      g.add(
        new Konva.Text({
          x: s.center.x - s.radius,
          y: s.center.y - s.radius - 16,
          width: s.radius * 2,
          align: 'center',
          text: `居民点·${s.name}`,
          fontSize: 11,
          fill: '#5b3fa8',
          stroke: '#ffffff',
          strokeWidth: 2,
        }),
      );
      this.overlayGroup.add(g);
    }
  }

  /* ---------------- 状态同步（Solid 响应式调用） ---------------- */

  /** 应用单层的开关 / 透明度 / 混合方式 */
  applyLayerVisual(id: LayerId): void {
    const state = store.layers[id];
    const layer = this.layers[id];
    layer.visible(state.visible);
    const el = layer.getCanvas()._canvas;
    el.style.opacity = String(state.opacity);
    el.style.mixBlendMode = blendToCss(state.blend);
    layer.batchDraw();
  }

  /** 配色切换：重建对应图层的着色 */
  applyScheme(id: LayerId): void {
    const schemeId = store.layers[id].schemeId;
    if (id === 'resistance') {
      const scheme = getScheme(schemeId) as (typeof RESISTANCE_SCHEMES)[number];
      const canvas = this.resistanceImage?.image() as HTMLCanvasElement | undefined;
      if (canvas) {
        this.refreshResistanceCanvas(canvas, scheme.stops);
        this.layers.resistance.batchDraw();
      }
    } else if (id === 'corridor') {
      const scheme = getScheme(schemeId) as (typeof CORRIDOR_SCHEMES)[number];
      // 冲突段（带 dash）保持红/橙警示色，只改廊道本体、端点与标签
      this.groups.corridor.find('Line').forEach((node) => {
        const line = node as Konva.Line;
        if (!line.dash().length) {
          line.stroke(scheme.color);
          line.strokeWidth(scheme.width);
        }
      });
      this.groups.corridor.find('Circle').forEach((node) => (node as Konva.Circle).fill(scheme.color));
      this.groups.corridor.find('Text').forEach((node) => (node as Konva.Text).fill(scheme.color));
      this.layers.corridor.batchDraw();
    } else if (id === 'disturbance') {
      const scheme = getScheme(schemeId) as (typeof DISTURBANCE_SCHEMES)[number];
      this.groups.disturbance.find('Line').forEach((node) => (node as Konva.Line).stroke(scheme.color));
      this.groups.disturbance.find('Circle').forEach((node) => {
        const c = node as Konva.Circle;
        c.fill(scheme.color);
        c.stroke(scheme.color);
      });
      this.layers.disturbance.batchDraw();
    } else if (id === 'buffer') {
      this.queueBufferRedraw();
    }
  }

  /** 蒙版 / 缓冲区配色变化时重绘缓冲位图（含 destination-out 擦除） */
  redrawBuffer(): void {
    const ctx = this.bufferCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, WORLD_W, WORLD_H);
    const scheme = getScheme(store.layers.buffer.schemeId) as (typeof BUFFER_SCHEMES)[number];
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = scheme.fill;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const z of sampleData.buffers) {
      ctx.lineWidth = z.halfWidth * 2;
      ctx.beginPath();
      z.center.forEach((p, i) => {
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
    }
    // 蒙版擦除：所有已提交笔划 + 当前活动笔划
    const all = this.activeStroke ? [...store.strokes, this.activeStroke] : store.strokes;
    if (all.length) {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = '#000';
      ctx.fillStyle = '#000';
      for (const st of all) {
        ctx.lineWidth = st.radius * 2;
        ctx.beginPath();
        st.points.forEach((p, i) => {
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.stroke();
        // 单点点击擦除
        for (const p of st.points) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, st.radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    this.bufferImage.getLayer()?.batchDraw();
  }

  queueBufferRedraw(): void {
    if (this.rafQueued) return;
    this.rafQueued = true;
    requestAnimationFrame(() => {
      this.rafQueued = false;
      if (!this.destroyed) this.redrawBuffer();
    });
  }

  setSettlementsVisible(visible: boolean): void {
    this.overlayGroup.find('Group').forEach((g) => {
      if (g.name().indexOf('settlement-') === 0) g.visible(visible);
    });
    this.overlayLayer.batchDraw();
  }

  /* ---------------- 视口 ---------------- */

  private applyViewport(): void {
    const { scale, x, y, rotationDeg } = this.viewport;
    for (const id of LAYER_CANVAS) {
      const g = this.groups[id];
      g.scale({ x: scale, y: scale });
      g.rotation(rotationDeg);
      g.position({ x, y });
    }
    this.overlayGroup.scale({ x: scale, y: scale });
    this.overlayGroup.rotation(rotationDeg);
    this.overlayGroup.position({ x, y });
    this.stage.batchDraw();
  }

  fitView(): void {
    const cw = this.stage.width();
    const ch = this.stage.height();
    const scale = Math.min(cw / WORLD_W, ch / WORLD_H) * 0.92;
    this.viewport = {
      scale,
      x: (cw - WORLD_W * scale) / 2,
      y: (ch - WORLD_H * scale) / 2,
      rotationDeg: 0,
    };
    this.applyViewport();
  }

  zoomBy(factor: number): void {
    const pointer = this.stage.getPointerPosition() ?? {
      x: this.stage.width() / 2,
      y: this.stage.height() / 2,
    };
    const local = this.toLocal(pointer);
    const next = Math.max(0.2, Math.min(12, this.viewport.scale * factor));
    this.viewport.scale = next;
    this.viewport.x = pointer.x - this.rotatedX(local.x * next, local.y * next);
    this.viewport.y = pointer.y - this.rotatedY(local.x * next, local.y * next);
    this.applyViewport();
  }

  rotateBy(deltaDeg: number): void {
    const cx = this.stage.width() / 2;
    const cy = this.stage.height() / 2;
    const local = this.toLocal({ x: cx, y: cy });
    this.viewport.rotationDeg = this.viewport.rotationDeg + deltaDeg;
    this.viewport.x = cx - this.rotatedX(local.x * this.viewport.scale, local.y * this.viewport.scale);
    this.viewport.y = cy - this.rotatedY(local.x * this.viewport.scale, local.y * this.viewport.scale);
    this.applyViewport();
  }

  getViewport(): Viewport {
    return { ...this.viewport };
  }

  /** 视角切换：350 ms 缓动动画 */
  animateViewport(target: Viewport): void {
    const token = ++this.tweenToken;
    const from = { ...this.viewport };
    const start = performance.now();
    const dur = 350;
    const step = (now: number) => {
      if (token !== this.tweenToken || this.destroyed) return;
      const t = Math.min(1, (now - start) / dur);
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      this.viewport = {
        scale: from.scale + (target.scale - from.scale) * e,
        x: from.x + (target.x - from.x) * e,
        y: from.y + (target.y - from.y) * e,
        rotationDeg: from.rotationDeg + (target.rotationDeg - from.rotationDeg) * e,
      };
      this.applyViewport();
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  private rotatedX(lx: number, ly: number): number {
    const r = (this.viewport.rotationDeg * Math.PI) / 180;
    return Math.cos(r) * lx - Math.sin(r) * ly;
  }

  private rotatedY(lx: number, ly: number): number {
    const r = (this.viewport.rotationDeg * Math.PI) / 180;
    return Math.sin(r) * lx + Math.cos(r) * ly;
  }

  toLocal(screen: Pt): Pt {
    const vx = screen.x - this.viewport.x;
    const vy = screen.y - this.viewport.y;
    const r = (-this.viewport.rotationDeg * Math.PI) / 180;
    const s = this.viewport.scale;
    return {
      x: (Math.cos(r) * vx + Math.sin(r) * vy) / s,
      y: (-Math.sin(r) * vx + Math.cos(r) * vy) / s,
    };
  }

  private handleResize(): void {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;
    this.stage.size({ width: w, height: h });
    this.stage.batchDraw();
  }

  /* ---------------- 指针交互 ---------------- */

  private bindEvents(): void {
    const stage = this.stage;
    stage.on('wheel', (e) => {
      e.evt.preventDefault();
      this.zoomBy(e.evt.deltaY < 0 ? 1.12 : 1 / 1.12);
    });
    stage.on('pointerdown', (e) => this.onPointerDown(e));
    stage.on('pointermove', (e) => this.onPointerMove(e));
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('keydown', this.onKeyDown);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      this.activeStroke = null;
      this.selectPoints = [];
      this.selectionLine.visible(false);
      this.overlayLayer.batchDraw();
    }
  };

  private onPointerDown(e: Konva.KonvaEventObject<PointerEvent>): void {
    const pos = this.stage.getPointerPosition();
    if (!pos) return;
    const local = this.toLocal(pos);
    if (store.tool === 'pan') {
      this.panStart = { px: pos.x, py: pos.y, vx: this.viewport.x, vy: this.viewport.y };
      this.container.style.cursor = 'grabbing';
    } else if (store.tool === 'erase') {
      this.strokeSeq++;
      this.activeStroke = {
        id: -this.strokeSeq,
        points: [local],
        radius: store.brushSize / this.viewport.scale,
      };
      this.queueBufferRedraw();
    } else if (store.tool === 'select') {
      this.selectPoints = [local];
      this.selectionLine.visible(true);
      this.selectionLine.points([local.x, local.y]);
      this.overlayLayer.batchDraw();
    }
    e.evt.preventDefault();
  }

  private onPointerMove(e: Konva.KonvaEventObject<PointerEvent>): void {
    const pos = this.stage.getPointerPosition();
    if (!pos) return;
    const local = this.toLocal(pos);

    if (store.tool === 'erase') {
      this.brushCursor.visible(true);
      this.brushCursor.position(pos);
      this.brushCursor.radius(store.brushSize / 2);
      this.cursorLayer.batchDraw();
      if (this.activeStroke) {
        const last = this.activeStroke.points[this.activeStroke.points.length - 1];
        if (Math.hypot(local.x - last.x, local.y - last.y) > 2) {
          this.activeStroke.points.push(local);
          this.queueBufferRedraw();
        }
      }
    } else {
      this.brushCursor.visible(false);
      this.cursorLayer.batchDraw();
    }

    if (store.tool === 'pan' && this.panStart) {
      this.viewport.x = this.panStart.vx + (pos.x - this.panStart.px);
      this.viewport.y = this.panStart.vy + (pos.y - this.panStart.py);
      this.applyViewport();
    } else if (store.tool === 'select' && this.selectPoints.length) {
      this.selectPoints.push(local);
      this.selectionLine.points(this.selectPoints.flatMap((p) => [p.x, p.y]));
      this.overlayLayer.batchDraw();
    }
    e.evt.preventDefault?.();
  }

  private onPointerUp = (): void => {
    if (store.tool === 'pan') {
      this.panStart = null;
      this.container.style.cursor = store.tool === 'pan' ? 'grab' : 'crosshair';
    } else if (store.tool === 'erase' && this.activeStroke) {
      const stroke = { ...this.activeStroke, id: this.strokeSeq };
      this.activeStroke = null;
      this.callbacks.onEraseStroke(stroke);
    } else if (store.tool === 'select' && this.selectPoints.length >= 3) {
      const poly = this.selectPoints.slice();
      this.selectPoints = [];
      this.callbacks.onSelectionComplete(poly);
    } else {
      this.selectPoints = [];
      this.selectionLine.visible(false);
      this.overlayLayer.batchDraw();
    }
  };

  setCursorForTool(tool: string): void {
    this.container.style.cursor = tool === 'pan' ? 'grab' : 'crosshair';
    if (tool !== 'erase') {
      this.brushCursor.visible(false);
      this.cursorLayer.batchDraw();
    }
  }

  showSelection(poly: Pt[] | null): void {
    if (!poly) {
      this.selectionLine.visible(false);
    } else {
      this.selectionLine.visible(true);
      this.selectionLine.points(poly.flatMap((p) => [p.x, p.y]));
    }
    this.overlayLayer.batchDraw();
  }

  destroy(): void {
    this.destroyed = true;
    this.tweenToken++;
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('keydown', this.onKeyDown);
    this.resizeObserver.disconnect();
    this.stage.destroy();
  }
}
