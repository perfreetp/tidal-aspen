import { onCleanup, onMount } from 'solid-js';
import Toolbar from './components/Toolbar';
import LayerPanel from './components/LayerPanel';
import LegendPanel from './components/LegendPanel';
import ViewpointPanel from './components/ViewpointPanel';
import StatsPopup from './components/StatsPopup';
import StageView from './components/StageView';
import { initHistory, redo, undo } from './store/reviewStore';

export default function App() {
  const onKey = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      undo();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
    }
  };

  onMount(() => {
    initHistory();
    window.addEventListener('keydown', onKey);
  });

  onCleanup(() => window.removeEventListener('keydown', onKey));

  return (
    <div class="app-shell">
      <Toolbar />
      <div class="workspace">
        <aside class="side-left">
          <LayerPanel />
          <ViewpointPanel />
        </aside>
        <main class="stage-wrap">
          <StageView />
          <StatsPopup />
          <div class="stage-scalebar">
            世界坐标 1000 × 760（1 单位 = 10 m）· 滚轮缩放 · 拖动平移 · 旋转后蒙版自动对齐
          </div>
        </main>
        <aside class="side-right">
          <LegendPanel />
        </aside>
      </div>
    </div>
  );
}
