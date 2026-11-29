<template>
  <aside class="side-panel">
    <section class="card">
      <h3>① 三级缓冲宽度（米）</h3>
      <div v-for="(lv, i) in levelMeta" :key="lv.key" class="slider-row">
        <div class="slider-head">
          <span class="dot" :style="{ background: lv.fill }"></span>
          <label>{{ lv.name }}</label>
          <input
            class="num"
            type="number"
            :min="widthBounds[i].min"
            :max="widthBounds[i].max"
            :value="store.scenario.widths[i]"
            @input="onNum(i, $event.target.value)"
          />
          <span class="unit">m</span>
        </div>
        <input
          type="range"
          :min="widthBounds[i].min"
          :max="widthBounds[i].max"
          step="1"
          :value="store.scenario.widths[i]"
          :style="accent(lv.color)"
          @input="setWidth(i, $event.target.value)"
        />
      </div>
      <div class="dep-tip">宽度依赖：一级 ≤ 二级 ≤ 三级，拖动越界时自动联动</div>
      <button class="ghost" @click="resetWidths">复位为 30 / 60 / 120</button>
    </section>

    <section class="card">
      <h3>② 越界裁剪（保护地边界）</h3>
      <div class="stat-grid">
        <div v-for="(lv, i) in levelMeta" :key="lv.key" class="stat">
          <div class="stat-label">
            <span class="dot" :style="{ background: lv.fill }"></span>{{ lv.name }}越界
          </div>
          <div class="stat-val" :class="{ danger: store.stats.outsideAreas[i] > 1 }">
            {{ Math.round(store.stats.outsideAreas[i]) }} m²
          </div>
        </div>
      </div>
      <div class="btn-row">
        <button class="primary" @click="clipAll">沿边界裁掉全部越界段</button>
        <button class="ghost" @click="undoClip" :disabled="!store.scenario.clips.length">撤销上次手裁</button>
        <button class="ghost" @click="clearClips" :disabled="!store.scenario.clips.length">清空手裁 ({{ store.scenario.clips.length }})</button>
      </div>
      <p class="note">手裁段随场景保存；修改廊道中线重生成缓冲带时，已裁范围继续生效。</p>
    </section>

    <section class="card">
      <h3>③ 阻力面分段着色</h3>
      <label class="switch-row">
        <input type="checkbox" v-model="store.showResistance" />
        <span>叠加阻力面，按阻力高低给缓冲带分段着色</span>
      </label>
      <div class="ramp">
        <span>低</span>
        <div class="ramp-bar"></div>
        <span>高</span>
      </div>
      <label class="kv">
        栅格（m）
        <input type="number" min="10" max="60" step="5" v-model.number="cellSize" @change="resistChange" />
      </label>
    </section>

    <section class="card">
      <h3>④ 图层与底图</h3>
      <label v-for="l in layerToggles" :key="l.key" class="switch-row">
        <input type="checkbox" v-model="store.layerVisible[l.key]" />
        <span>{{ l.label }}</span>
      </label>
    </section>

    <section class="card">
      <h3>⑤ 可复现场景</h3>
      <label class="kv">种子
        <input type="text" v-model="seedDraft" @keydown.enter="applySeed" />
      </label>
      <div class="btn-row">
        <button class="primary" @click="applySeed">按种子重建</button>
        <button class="ghost" @click="randomSeed">随机种子</button>
      </div>
      <div class="fingerprint">
        <div>场景指纹</div>
        <code>{{ fp }}</code>
      </div>
      <div class="btn-row">
        <button class="ghost" @click="exportJson">导出场景 JSON</button>
        <button class="ghost" @click="importJson">导入场景</button>
        <input ref="fileRef" type="file" accept=".json,application/json" hidden @change="onFile" />
      </div>
      <p class="note">同一组种子与参数（含手裁记录）必然复现同一套缓冲结果。</p>
    </section>

    <section class="card">
      <h3>⑥ 成果布局图导出</h3>
      <label class="kv">图名
        <input type="text" v-model="store.exportMeta.title" />
      </label>
      <label class="kv">项目名称
        <input type="text" v-model="store.exportMeta.project" />
      </label>
      <label class="kv">设计单位
        <input type="text" v-model="store.exportMeta.designer" placeholder="施工设计单位" />
      </label>
      <label class="kv">图号
        <input type="text" v-model="store.exportMeta.drawingNo" />
      </label>
      <div class="btn-row">
        <button class="primary" @click="doExport('png')">导出 A3 布局 PNG</button>
        <button class="ghost" @click="doExport('svg')">导出 A3 布局 SVG</button>
      </div>
    </section>
  </aside>
</template>

<script setup>
import { ref } from 'vue'
import {
  store, fp, setWidth, resetWidths, widthBounds, levelMeta,
  regenerate, serializeScenario, loadScenarioJson, getEngine
} from '../store.js'
import { exportLayout, downloadDataUrl, downloadText } from '../engine/exportLayout.js'
import { toast as flash } from '../ui.js'

const seedDraft = ref(store.seedInput)
const fileRef = ref(null)
const cellSize = ref(store.scenario.resistance.cellSize)

const layerToggles = [
  { key: 'boundary', label: '保护地边界' },
  { key: 'patch', label: '栖息地斑块' },
  { key: 'road', label: '道路' },
  { key: 'stone', label: '踏脚石节点' },
  { key: 'resistance', label: '阻力面' },
  { key: 'clip', label: '手裁范围' }
]

const accent = (color) => ({ '--accent': color })

function onNum(i, v) {
  if (v === '' || v == null) return
  setWidth(i, Number(v))
}

function clipAll() {
  const n = getEngine()?.clipAllOutside() || 0
  flash(`已沿边界裁掉 ${n} 个越界段`)
}
function undoClip() {
  getEngine()?.undoLastClip()
}
function clearClips() {
  getEngine()?.clearClips()
}
function resistChange() {
  store.scenario.resistance.cellSize = cellSize.value
  getEngine()?.requestLight()
}

function applySeed() {
  regenerate(seedDraft.value || 'default')
  cellSize.value = store.scenario.resistance.cellSize
}
function randomSeed() {
  seedDraft.value = 'seed-' + Math.random().toString(36).slice(2, 10)
  applySeed()
}

function exportJson() {
  downloadText(serializeScenario(), `corridor-scenario-${store.scenario.seed}.json`, 'application/json')
}
function importJson() {
  fileRef.value?.click()
}
function onFile(e) {
  const f = e.target.files?.[0]
  if (!f) return
  const reader = new FileReader()
  reader.onload = () => {
    try {
      loadScenarioJson(String(reader.result))
      seedDraft.value = store.seedInput
      cellSize.value = store.scenario.resistance.cellSize
      flash('场景已导入并复现')
    } catch (err) {
      alert('导入失败：' + err.message)
    }
  }
  reader.readAsText(f)
  e.target.value = ''
}

function doExport(mode) {
  try {
    const out = exportLayout(store.scenario, getEngine(), mode, {
      ...store.exportMeta,
      fingerprint: fp.value
    })
    const name = `廊道缓冲成果图-${store.scenario.seed}.${mode}`
    if (mode === 'svg') downloadText(out, name)
    else downloadDataUrl(out, name)
    flash(`${mode.toUpperCase()} 布局图已导出`)
  } catch (err) {
    console.error(err)
    alert('导出失败：' + err.message)
  }
}
</script>
