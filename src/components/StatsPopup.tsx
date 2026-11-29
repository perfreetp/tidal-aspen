import { createMemo, For, Show } from 'solid-js';
import { sampleData } from '../data/sampleData';
import { computeSelectionStats } from '../lib/geometry';
import { setSelectionPolygon, store } from '../store/reviewStore';

function fmtLen(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${m.toFixed(0)} m`;
}

function fmtArea(m2: number): string {
  return m2 >= 10000 ? `${(m2 / 10000).toFixed(2)} 公顷` : `${m2.toFixed(0)} m²`;
}

export default function StatsPopup() {
  const stats = createMemo(() => {
    const poly = store.selectionPolygon;
    if (!poly || poly.length < 3) return null;
    return computeSelectionStats(
      poly,
      sampleData.corridors,
      sampleData.buffers,
      sampleData.disturbances,
      sampleData.grid,
    );
  });

  return (
    <Show when={stats()}>
      {(s) => (
        <div class="stats-popup">
          <div class="stats-head">
            <h3>圈选区域覆盖统计</h3>
            <button class="stats-close" title="关闭" onClick={() => setSelectionPolygon(null)}>
              ×
            </button>
          </div>

          <div class="stats-grid">
            <div class="stat-cell">
              <span class="stat-num">{fmtArea(s().areaM2)}</span>
              <span class="stat-cap">圈选面积</span>
            </div>
            <div class="stat-cell">
              <span class="stat-num">{fmtLen(s().corridorLengthM)}</span>
              <span class="stat-cap">廊道总长</span>
            </div>
            <div class="stat-cell">
              <span class="stat-num">{fmtArea(s().bufferAreaM2)}</span>
              <span class="stat-cap">缓冲区面积</span>
            </div>
            <div class="stat-cell">
              <span class="stat-num">{(s().resistanceAvg * 100).toFixed(0)}</span>
              <span class="stat-cap">平均阻力指数</span>
            </div>
          </div>

          <div class="stats-section">
            <h4>廊道覆盖（{s().corridorHits.length}）</h4>
            <Show when={s().corridorHits.length} fallback={<p class="empty">无廊道穿过</p>}>
              <For each={s().corridorHits}>
                {(h) => (
                  <div class="stats-row">
                    <span>{h.name}</span>
                    <em>{fmtLen(h.lengthM)}</em>
                  </div>
                )}
              </For>
            </Show>
          </div>

          <div class="stats-section">
            <h4>缓冲区覆盖（{s().bufferHits.length}）</h4>
            <Show when={s().bufferHits.length} fallback={<p class="empty">无缓冲区覆盖</p>}>
              <For each={s().bufferHits}>
                {(h) => (
                  <div class="stats-row">
                    <span>{h.corridorId} 缓冲带</span>
                    <em>{fmtArea(h.areaM2)}</em>
                  </div>
                )}
              </For>
            </Show>
          </div>

          <div class="stats-section">
            <h4>冲突段（{s().conflicts.length}）</h4>
            <Show when={s().conflicts.length} fallback={<p class="empty good">未发现冲突段</p>}>
              <For each={s().conflicts}>
                {(c) => (
                  <div class="stats-row conflict">
                    <span>
                      <i classList={{ high: c.type === 'high-resistance', dis: c.type === 'disturbance' }}></i>
                      {c.corridor} → {c.target}
                      <small>
                        位置({c.anchor.x.toFixed(0)}, {c.anchor.y.toFixed(0)})
                      </small>
                    </span>
                    <em>{fmtLen(c.lengthM)}</em>
                  </div>
                )}
              </For>
            </Show>
          </div>

          <div class="stats-section">
            <h4>干扰要素命中（{s().disturbanceHits.length}）</h4>
            <Show
              when={s().disturbanceHits.length}
              fallback={<p class="empty good">无干扰要素</p>}
            >
              <div class="tag-row">
                <For each={s().disturbanceHits}>
                  {(name) => <span class="tag">{name}</span>}
                </For>
              </div>
            </Show>
          </div>
        </div>
      )}
    </Show>
  );
}
