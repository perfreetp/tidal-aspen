import { fovHalfAngleDeg, minElevationDeg } from '../core/coverage.js';
import { download, draftJson, pointingCsv, stationsCsv } from '../core/exporter.js';
import { MISSIONS } from '../core/orbit.js';
import { store, type AppState } from '../core/store.js';

/** 参数面板:任务/种子/站数/站间距/口径 + 站址锁定表 + 导出 */
export class ParamPanel extends HTMLElement {
  private state!: AppState;

  connectedCallback() {
    store.subscribe((s) => {
      this.state = s;
      this.render();
    });
  }

  private render() {
    const s = this.state;
    const p = s.params;
    const mission = MISSIONS[p.missionIndex];
    const fov = fovHalfAngleDeg(p.diameterM, mission.band);
    const minEl = minElevationDeg(p.diameterM, mission.band);

    const totalSamples = s.coverage.coveredPerPass.reduce((a, c) => a + c.length, 0);
    const covSamples = s.coverage.coveredPerPass.reduce(
      (a, c) => a + c.filter(Boolean).length,
      0
    );
    const covPct = totalSamples ? ((covSamples / totalSamples) * 100).toFixed(1) : '0.0';
    const gapMin = (s.coverage.gaps.reduce((a, g) => a + g.durationS, 0) / 60).toFixed(0);

    this.innerHTML = `
      <section>
        <h3>任务与测控需求</h3>
        <label>任务轨道
          <select id="mission">
            ${MISSIONS.map(
              (m, i) =>
                `<option value="${i}" ${i === p.missionIndex ? 'selected' : ''}>${m.name} · ${m.band} 频段 · ${m.altitudeKm}km</option>`
            ).join('')}
          </select>
        </label>
        <div class="row">
          <label>种子
            <input id="seed" type="text" value="${p.seed}" />
          </label>
          <button id="dice" title="换一套布局">🎲</button>
        </div>
      </section>
      <section>
        <h3>布局参数 <span class="hint">(仅影响未锁站址)</span></h3>
        <label>站数 <b>${p.count}</b> (锁定 ${s.stations.filter((x) => x.locked).length})
          <input id="count" type="range" min="3" max="16" step="1" value="${p.count}" />
        </label>
        <label>站间距 <b>${p.spacingKm}</b> km
          <input id="spacing" type="range" min="200" max="1500" step="25" value="${p.spacingKm}" />
        </label>
        <label>天线口径
          <select id="diameter">
            ${[3.7, 7.3, 13].map(
              (d) => `<option value="${d}" ${d === p.diameterM ? 'selected' : ''}>${d} m</option>`
            ).join('')}
          </select>
        </label>
        <div class="meta">视场半角 ${fov}° · 最低仰角 ${minEl}° · 频段 ${mission.band}</div>
      </section>
      <section>
        <h3>试算结果</h3>
        <div class="meta">过境 ${s.passes.length} 次 · 覆盖 ${covPct}% · 空隙 ${s.coverage.gaps.length} 处 / ${gapMin} min</div>
      </section>
      <section>
        <h3>站址(点击定位,拖动球面标记可手调)</h3>
        <div class="stations">
          ${s.stations
            .map(
              (st) => `
            <div class="station ${st.id === s.selectedStationId ? 'sel' : ''}" data-id="${st.id}">
              <span class="sid">${st.id}</span>
              <span class="sll">${st.lat.toFixed(2)}, ${st.lon.toFixed(2)}</span>
              <button class="lock ${st.locked ? 'on' : ''}" data-lock="${st.id}" title="锁定后参数改动不再移动该站">
                ${st.locked ? '🚩' : '⚑'}
              </button>
            </div>`
            )
            .join('')}
        </div>
      </section>
      <section>
        <h3>导出</h3>
        <div class="row">
          <button id="expSt">站址表 CSV</button>
          <button id="expPt">指向参数 CSV</button>
          <button id="expJson">草案 JSON</button>
        </div>
      </section>
    `;

    this.querySelector<HTMLSelectElement>('#mission')!.onchange = (e) =>
      store.setParams({ missionIndex: +(e.target as HTMLSelectElement).value });
    this.querySelector<HTMLInputElement>('#seed')!.onchange = (e) =>
      store.setParams({ seed: (e.target as HTMLInputElement).value });
    this.querySelector('#dice')!.addEventListener('click', () => store.randomizeSeed());
    this.querySelector<HTMLInputElement>('#count')!.oninput = (e) =>
      store.setParams({ count: +(e.target as HTMLInputElement).value });
    this.querySelector<HTMLInputElement>('#spacing')!.oninput = (e) =>
      store.setParams({ spacingKm: +(e.target as HTMLInputElement).value });
    this.querySelector<HTMLSelectElement>('#diameter')!.onchange = (e) =>
      store.setParams({ diameterM: +(e.target as HTMLSelectElement).value });

    this.querySelectorAll<HTMLElement>('[data-lock]').forEach((b) => {
      b.onclick = (ev) => {
        ev.stopPropagation();
        store.toggleLock(b.dataset.lock!);
      };
    });
    this.querySelectorAll<HTMLElement>('.station').forEach((row) => {
      row.onclick = () => store.selectStation(row.dataset.id!);
    });

    this.querySelector('#expSt')!.addEventListener('click', () =>
      download(`stations_${p.seed}.csv`, stationsCsv(this.state), 'text/csv')
    );
    this.querySelector('#expPt')!.addEventListener('click', () =>
      download(`pointing_${p.seed}.csv`, pointingCsv(this.state), 'text/csv')
    );
    this.querySelector('#expJson')!.addEventListener('click', () =>
      download(`draft_${p.seed}.json`, draftJson(this.state), 'application/json')
    );
  }
}

customElements.define('param-panel', ParamPanel);
