import { For, Show } from 'solid-js';
import {
  applyViewpoint,
  removeViewpoint,
  saveViewpoint,
  store,
} from '../store/reviewStore';
import { getStageManager } from './StageView';

export default function ViewpointPanel() {
  const save = () => {
    const name = `视角 ${store.viewpoints.length + 1}`;
    const vp = getStageManager()?.getViewport();
    if (!vp) return;
    saveViewpoint(name, vp);
  };

  const switchTo = (id: string) => {
    const vp = applyViewpoint(id);
    if (vp) getStageManager()?.animateViewport(vp.viewport);
  };

  return (
    <section class="panel viewpoint-panel">
      <h2 class="panel-title">
        评审视角
        <button class="save-vp" onClick={save}>＋ 保存当前叠合</button>
      </h2>
      <Show
        when={store.viewpoints.length}
        fallback={<p class="empty">调整配色与透明度后保存视角，汇报时一键切换对比廊道走向。</p>}
      >
        <ul class="vp-list">
          <For each={store.viewpoints}>
            {(vp) => (
              <li classList={{ active: store.activeViewpointId === vp.id }}>
                <button class="vp-switch" title="切换到该视角" onClick={() => switchTo(vp.id)}>
                  <strong>{vp.name}</strong>
                  <small>
                    缩放 {vp.viewport.scale.toFixed(2)} · 旋转 {vp.viewport.rotationDeg.toFixed(0)}° ·
                    阻力面 {Math.round(vp.layers.resistance.opacity * 100)}% ·
                    缓冲区 {Math.round(vp.layers.buffer.opacity * 100)}%
                  </small>
                </button>
                <button class="vp-del" title="删除视角" onClick={() => removeViewpoint(vp.id)}>
                  ×
                </button>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </section>
  );
}
