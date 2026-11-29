import {
  redo,
  setBrushSize,
  setTool,
  store,
  toggleSettlements,
  undo,
} from '../store/reviewStore';
import { getStageManager } from './StageView';

export default function Toolbar() {
  const mgr = () => getStageManager();

  return (
    <header class="toolbar">
      <div class="brand">
        <span class="brand-mark">廊</span>
        <div>
          <h1>廊道方案叠合评审</h1>
          <small>阻力面 · 廊道 · 缓冲区 · 人类干扰 半透明叠合</small>
        </div>
      </div>

      <div class="tool-group">
        <button
          classList={{ active: store.tool === 'pan' }}
          title="平移（滚轮缩放）"
          onClick={() => setTool('pan')}
        >
          ✥ 平移
        </button>
        <button
          classList={{ active: store.tool === 'erase' }}
          title="在缓冲区层擦除居民点重叠部分"
          onClick={() => setTool('erase')}
        >
          ◌ 蒙版擦除
        </button>
        <button
          classList={{ active: store.tool === 'select' }}
          title="手绘圈选区域，统计各层覆盖"
          onClick={() => setTool('select')}
        >
          ⬠ 圈选统计
        </button>
      </div>

      <div class="tool-group" classList={{ dimmed: store.tool !== 'erase' }}>
        <span class="tool-label">笔刷</span>
        <input
          type="range"
          min={8}
          max={80}
          step={2}
          value={store.brushSize}
          onInput={(e) => setBrushSize(Number(e.currentTarget.value))}
        />
        <em class="brush-readout">{store.brushSize}px</em>
      </div>

      <div class="tool-group">
        <button title="放大" onClick={() => mgr()?.zoomBy(1.2)}>＋</button>
        <button title="缩小" onClick={() => mgr()?.zoomBy(1 / 1.2)}>－</button>
        <button title="顺时针旋转 15°" onClick={() => mgr()?.rotateBy(15)}>⟳</button>
        <button title="逆时针旋转 15°" onClick={() => mgr()?.rotateBy(-15)}>⟲</button>
        <button title="适配窗口" onClick={() => mgr()?.fitView()}>适配</button>
        <button
          classList={{ active: store.showSettlements }}
          title="居民点参照标记开关"
          onClick={() => toggleSettlements()}
        >
          居民点
        </button>
      </div>

      <div class="tool-group history-group">
        <button title="撤销（Ctrl+Z）" disabled={store.historyIndex <= 0} onClick={() => undo()}>
          ↶ 撤销
        </button>
        <button
          title="重做（Ctrl+Y）"
          disabled={store.historyIndex >= store.history.length - 1}
          onClick={() => redo()}
        >
          ↷ 重做
        </button>
        <span class="history-pos">
          {Math.max(0, store.historyIndex)}/{Math.max(0, store.history.length - 1)}
        </span>
      </div>
    </header>
  );
}
