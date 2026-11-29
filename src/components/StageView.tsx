import { createEffect, onCleanup, onMount } from 'solid-js';
import { StageManager } from '../konva/StageManager';
import {
  addEraseStroke,
  setSelectionPolygon,
  store,
} from '../store/reviewStore';
import { LAYER_ORDER } from '../data/schemes';
import type { EraseStroke, LayerId } from '../types';

let managerRef: StageManager | null = null;

export function getStageManager(): StageManager | null {
  return managerRef;
}

export default function StageView() {
  let container: HTMLDivElement | undefined;
  let manager: StageManager;

  onMount(() => {
    if (!container) return;
    manager = new StageManager(container, {
      onEraseStroke: (stroke: EraseStroke) => addEraseStroke(stroke),
      onSelectionComplete: (polygon) => setSelectionPolygon(polygon),
    });
    managerRef = manager;

    // 各层视觉（开关 / 透明度 / 混合）响应式同步
    createEffect(() => {
      for (const id of LAYER_ORDER) {
        const s = store.layers[id];
        // 订阅 visible / opacity / blend
        void s.visible;
        void s.opacity;
        void s.blend;
        manager.applyLayerVisual(id);
      }
    });

    // 配色切换
    createEffect(() => {
      (Object.keys(store.layers) as LayerId[]).forEach((id) => {
        void store.layers[id].schemeId;
      });
      for (const id of LAYER_ORDER) manager.applyScheme(id);
    });

    // 蒙版笔划变化（撤销/重做截断、新增擦除）→ 重绘缓冲位图
    createEffect(() => {
      void store.strokes.length;
      manager.queueBufferRedraw();
    });

    // 居民点参照开关
    createEffect(() => {
      manager.setSettlementsVisible(store.showSettlements);
    });

    // 工具切换 → 鼠标样式
    createEffect(() => {
      manager.setCursorForTool(store.tool);
    });

    // 圈选多边形外部清空时同步舞台
    createEffect(() => {
      manager.showSelection(store.selectionPolygon);
    });

    onCleanup(() => {
      manager.destroy();
      managerRef = null;
    });
  });

  return <div class="stage-container" ref={container}></div>;
}
