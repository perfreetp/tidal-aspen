import { formatT } from '../core/geo.js';
import { store, type AppState } from '../core/store.js';

/** 空隙清单:列出全部覆盖空隙,点击联动球面高亮断点与相邻两站 */
export class GapList extends HTMLElement {
  private state!: AppState;

  connectedCallback() {
    store.subscribe((s) => {
      this.state = s;
      this.render();
    });
  }

  private render() {
    const s = this.state;
    const gaps = [...s.coverage.gaps].sort((a, b) => b.durationS - a.durationS);
    this.innerHTML = `
      <h3>覆盖空隙清单 <span class="hint">(${gaps.length} 处,按时长降序)</span></h3>
      ${
        gaps.length === 0
          ? '<div class="meta">当前布局无覆盖空隙 ✅</div>'
          : `<div class="gaps">
          ${gaps
            .map(
              (g) => `
            <div class="gap ${g.id === s.selectedGapId ? 'sel' : ''}" data-id="${g.id}">
              <div>
                <b>${g.id}</b> · ${g.passId} · ${g.band} 频段
                ${g.edge ? '<span class="edge">边缘</span>' : ''}
              </div>
              <div class="meta">
                ${formatT(g.startT)} – ${formatT(g.endT)} · ${(g.durationS / 60).toFixed(1)} min
                · 断点站 ${g.beforeStation ?? '—'} / ${g.afterStation ?? '—'}
              </div>
            </div>`
            )
            .join('')}
        </div>`
      }
    `;
    this.querySelectorAll<HTMLElement>('.gap').forEach((row) => {
      row.onclick = () =>
        store.selectGap(row.dataset.id === s.selectedGapId ? null : row.dataset.id!);
    });
  }
}

customElements.define('gap-list', GapList);
