import { For, Show } from 'solid-js';
import { LAYER_META, getScheme } from '../data/schemes';
import { store } from '../store/reviewStore';
import type { BufferScheme, CorridorScheme, DisturbanceScheme, ResistanceScheme } from '../types';

export default function LegendPanel() {
  const resScheme = () =>
    getScheme(store.layers.resistance.schemeId) as ResistanceScheme;
  const corScheme = () =>
    getScheme(store.layers.corridor.schemeId) as CorridorScheme;
  const bufScheme = () =>
    getScheme(store.layers.buffer.schemeId) as BufferScheme;
  const disScheme = () =>
    getScheme(store.layers.disturbance.schemeId) as DisturbanceScheme;

  const labels = ['低阻力', '较低', '中等', '较高', '高阻力'];

  return (
    <section class="panel legend-panel">
      <h2 class="panel-title">图例（随配色同步）</h2>

      <div class="legend-block">
        <h3>{LAYER_META.resistance.name} · {resScheme().name}</h3>
        <div
          class="legend-ramp"
          style={{
            background: `linear-gradient(to right, ${resScheme().stops.join(',')})`,
          }}
        ></div>
        <div class="legend-ticks">
          <For each={labels}>{(t) => <span>{t}</span>}</For>
        </div>
      </div>

      <div class="legend-block">
        <h3>{LAYER_META.corridor.name} · {corScheme().name}</h3>
        <div class="legend-line-row">
          <span
            class="legend-line"
            style={{
              background: corScheme().color,
              height: `${corScheme().width}px`,
            }}
          ></span>
          <span>廊道本体</span>
        </div>
        <div class="legend-line-row">
          <span class="legend-dash" style={{ 'border-color': '#d7191c' }}></span>
          <span>穿越高阻力区冲突段</span>
        </div>
        <div class="legend-line-row">
          <span class="legend-dash solid" style={{ 'border-color': '#f08c00' }}></span>
          <span>压覆干扰要素冲突段</span>
        </div>
      </div>

      <div class="legend-block">
        <h3>{LAYER_META.buffer.name} · {bufScheme().name}</h3>
        <div class="legend-swatch-row">
          <span class="legend-swatch" style={{ background: bufScheme().fill }}></span>
          <span>350 m 缓冲带（半透明）</span>
        </div>
        <div class="legend-swatch-row">
          <span class="legend-swatch erased"></span>
          <span>蒙版擦除区（透出下层）</span>
        </div>
      </div>

      <div class="legend-block">
        <h3>{LAYER_META.disturbance.name} · {disScheme().name}</h3>
        <div class="legend-swatch-row">
          <span class="legend-swatch" style={{ background: disScheme().color }}></span>
          <span>公路 / 矿区 / 农田 / 居民点</span>
        </div>
        <div class="legend-swatch-row">
          <span class="legend-swatch settlement"></span>
          <span>居民点参照（虚线圆）</span>
        </div>
      </div>

      <Show when={store.tool === 'erase'}>
        <p class="legend-tip">当前为擦除模式：笔划按世界坐标记录，缩放/旋转后蒙版与缓冲带保持对齐。</p>
      </Show>
    </section>
  );
}
