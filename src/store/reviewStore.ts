import { createStore, produce } from 'solid-js/store';
import type {
  EraseStroke,
  LayerId,
  LayerState,
  Snapshot,
  Viewpoint,
} from '../types';
import {
  BUFFER_SCHEMES,
  CORRIDOR_SCHEMES,
  DISTURBANCE_SCHEMES,
  RESISTANCE_SCHEMES,
} from '../data/schemes';

const DEFAULT_LAYERS: Record<LayerId, LayerState> = {
  resistance: { visible: true, opacity: 0.55, blend: 'normal', schemeId: RESISTANCE_SCHEMES[0].id },
  disturbance: { visible: true, opacity: 0.8, blend: 'normal', schemeId: DISTURBANCE_SCHEMES[0].id },
  buffer: { visible: true, opacity: 0.45, blend: 'multiply', schemeId: BUFFER_SCHEMES[0].id },
  corridor: { visible: true, opacity: 1, blend: 'normal', schemeId: CORRIDOR_SCHEMES[0].id },
};

export type ToolMode = 'pan' | 'erase' | 'select';

interface ReviewState {
  layers: Record<LayerId, LayerState>;
  tool: ToolMode;
  brushSize: number; // 屏幕像素
  strokes: EraseStroke[];
  history: Snapshot[];
  historyIndex: number; // 指向当前快照
  viewpoints: Viewpoint[];
  activeViewpointId: string | null;
  selectionPolygon: { x: number; y: number }[] | null;
  showSettlements: boolean;
}

export const [store, setStore] = createStore<ReviewState>({
  layers: structuredClone(DEFAULT_LAYERS),
  tool: 'pan',
  brushSize: 26,
  strokes: [],
  history: [],
  historyIndex: -1,
  viewpoints: [],
  activeViewpointId: null,
  selectionPolygon: null,
  showSettlements: true,
});

/** 生成当前视觉状态 + 蒙版笔划的深拷贝快照 */
export function takeSnapshot(label: string): Snapshot {
  return {
    label,
    layers: structuredClone(store.layers),
    strokes: structuredClone(store.strokes),
  };
}

/** 把快照压入历史：截断 redo 尾，再入栈 */
export function commitHistory(label: string): void {
  const snap = takeSnapshot(label);
  setStore(
    produce((s) => {
      s.history = s.history.slice(0, s.historyIndex + 1);
      s.history.push(snap);
      s.historyIndex = s.history.length - 1;
    }),
  );
}

function restoreSnapshot(snap: Snapshot): void {
  setStore(
    produce((s) => {
      s.layers = structuredClone(snap.layers);
      s.strokes = structuredClone(snap.strokes);
    }),
  );
}

export function undo(): void {
  if (store.historyIndex <= 0) return;
  const target = store.history[store.historyIndex - 1];
  setStore('historyIndex', store.historyIndex - 1);
  restoreSnapshot(target);
}

export function redo(): void {
  if (store.historyIndex >= store.history.length - 1) return;
  const target = store.history[store.historyIndex + 1];
  setStore('historyIndex', store.historyIndex + 1);
  restoreSnapshot(target);
}

export function canUndo(): boolean {
  return store.historyIndex > 0;
}

export function canRedo(): boolean {
  return store.historyIndex < store.history.length - 1;
}

/** 应用初始化时压入基线快照 */
export function initHistory(): void {
  if (store.history.length === 0) commitHistory('初始状态');
}

/* ---------------- 图层配置变更（带历史记录） ---------------- */

export function setLayerVisible(id: LayerId, visible: boolean): void {
  commitHistory(`${id} 图层${visible ? '开启' : '关闭'}`);
  setStore('layers', id, 'visible', visible);
}

export function setLayerBlend(id: LayerId, blend: LayerState['blend']): void {
  commitHistory(`${id} 混合方式切换`);
  setStore('layers', id, 'blend', blend);
}

export function setLayerScheme(id: LayerId, schemeId: string): void {
  commitHistory(`${id} 配色切换`);
  setStore('layers', id, 'schemeId', schemeId);
}

/**
 * 滑杆拖动期间只更新状态、不写历史；
 * 由调用方在 pointerup 时调用 commitOpacity() 合并为一步。
 */
export function setLayerOpacityLive(id: LayerId, opacity: number): void {
  setStore('layers', id, 'opacity', opacity);
}

export function commitOpacity(id: LayerId): void {
  commitHistory(`${id} 透明度调整`);
}

/* ---------------- 蒙版笔划 ---------------- */

export function addEraseStroke(stroke: EraseStroke): void {
  setStore('strokes', (list) => [...list, stroke]);
  commitHistory(`擦除笔划 #${stroke.id}`);
}

/* ---------------- 工具与视图 ---------------- */

export function setTool(tool: ToolMode): void {
  setStore('tool', tool);
  if (tool !== 'select') setStore('selectionPolygon', null);
}

export function setBrushSize(size: number): void {
  setStore('brushSize', size);
}

export function setSelectionPolygon(poly: { x: number; y: number }[] | null): void {
  setStore('selectionPolygon', poly);
}

export function toggleSettlements(): void {
  setStore('showSettlements', (v) => !v);
}

export function saveViewpoint(name: string, viewport: Viewpoint['viewport']): string {
  const id = `vp-${store.viewpoints.length + 1}-${store.viewpoints.reduce(
    (m, v) => Math.max(m, v.createdAt),
    0,
  )}`;
  const vp: Viewpoint = {
    id,
    name,
    createdAt: Date.now(),
    layers: structuredClone(store.layers),
    viewport: { ...viewport },
  };
  setStore(
    produce((s) => {
      s.viewpoints.push(vp);
      s.activeViewpointId = id;
    }),
  );
  return id;
}

export function applyViewpoint(id: string): Viewpoint | null {
  const vp = store.viewpoints.find((v) => v.id === id);
  if (!vp) return null;
  setStore(
    produce((s) => {
      s.layers = structuredClone(vp.layers);
      s.activeViewpointId = id;
    }),
  );
  return vp;
}

export function removeViewpoint(id: string): void {
  setStore(
    produce((s) => {
      s.viewpoints = s.viewpoints.filter((v) => v.id !== id);
      if (s.activeViewpointId === id) s.activeViewpointId = null;
    }),
  );
}

export function clearActiveViewpoint(): void {
  setStore('activeViewpointId', null);
}
