import { For, Show } from 'solid-js';
import {
  BLEND_MODES,
  BUFFER_SCHEMES,
  CORRIDOR_SCHEMES,
  DISTURBANCE_SCHEMES,
  LAYER_META,
  LAYER_ORDER,
  RESISTANCE_SCHEMES,
} from '../data/schemes';
import {
  commitOpacity,
  setLayerBlend,
  setLayerOpacityLive,
  setLayerScheme,
  setLayerVisible,
  store,
} from '../store/reviewStore';
import type { AnyScheme, LayerId } from '../types';

const SCHEME_MAP: Record<LayerId, AnyScheme[]> = {
  resistance: RESISTANCE_SCHEMES,
  corridor: CORRIDOR_SCHEMES,
  buffer: BUFFER_SCHEMES,
  disturbance: DISTURBANCE_SCHEMES,
};

export default function LayerPanel() {
  return (
    <section class="panel layer-panel">
      <h2 class="panel-title">图层控制</h2>
      <For each={LAYER_ORDER}>
        {(id) => {
          const schemes = SCHEME_MAP[id];
          return (
            <div class="layer-card" classList={{ 'is-off': !store.layers[id].visible }}>
              <div class="layer-head">
                <label class="switch">
                  <input
                    type="checkbox"
                    checked={store.layers[id].visible}
                    onChange={(e) => setLayerVisible(id, e.currentTarget.checked)}
                  />
                  <span class="switch-track"></span>
                </label>
                <div class="layer-name">
                  <strong>{LAYER_META[id].name}</strong>
                  <small>{LAYER_META[id].hint}</small>
                </div>
              </div>

              <div class="control-row">
                <span class="control-label">
                  透明度 <em>{Math.round(store.layers[id].opacity * 100)}%</em>
                </span>
                <input
                  class="opacity-slider"
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={store.layers[id].opacity}
                  onInput={(e) =>
                    setLayerOpacityLive(id, Number(e.currentTarget.value))
                  }
                  onChange={() => commitOpacity(id)}
                />
              </div>

              <div class="control-row">
                <span class="control-label">混合方式</span>
                <select
                  class="blend-select"
                  value={store.layers[id].blend}
                  onChange={(e) =>
                    setLayerBlend(id, e.currentTarget.value as (typeof store.layers)[LayerId]['blend'])
                  }
                >
                  <For each={BLEND_MODES}>
                    {(b) => <option value={b.id}>{b.name}</option>}
                  </For>
                </select>
              </div>

              <div class="control-row">
                <span class="control-label">
                  {id === 'corridor' ? '线色 / 线宽' : id === 'resistance' ? '色带方案' : '配色方案'}
                </span>
                <select
                  class="scheme-select"
                  value={store.layers[id].schemeId}
                  onChange={(e) => setLayerScheme(id, e.currentTarget.value)}
                >
                  <For each={schemes}>
                    {(s) => <option value={s.id}>{s.name}</option>}
                  </For>
                </select>
              </div>

              <Show when={id === 'buffer'}>
                <p class="mask-hint">提示：选「蒙版擦除」工具，在缓冲带上擦除与居民点重叠部分；Esc 取消当前笔划。</p>
              </Show>
            </div>
          );
        }}
      </For>
    </section>
  );
}
