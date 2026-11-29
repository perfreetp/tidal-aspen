// 全局响应式状态：场景参数、冲突清单、统计、可复现指纹
import { reactive, computed } from 'vue'
import { generateScenario } from './lib/demoData.js'
import { fingerprint } from './lib/random.js'
import { LEVELS, MIN_WIDTH, MAX_WIDTH } from './lib/constants.js'

const DEFAULT_SEED = 'eco-corridor-2026'

export const store = reactive({
  seedInput: DEFAULT_SEED,
  scenario: generateScenario(DEFAULT_SEED),
  tool: 'select',
  showResistance: false,
  layerVisible: {
    boundary: true, patch: true, road: true, stone: true, resistance: true, clip: true
  },
  conflicts: [],
  stats: { bandAreas: [0, 0, 0], outsideAreas: [0, 0, 0], clippedAreas: [0, 0, 0], clipCount: 0 },
  stones: [],
  selectedConflict: null,
  exportMeta: {
    title: '生态廊道多级缓冲区分析成果图',
    project: '生态廊道修复工程',
    designer: '',
    drawingNo: 'EC-BUF-01'
  }
})

export const fp = computed(() => fingerprint(store.scenario))

/** 改某一级宽度：保持 一级 ≤ 二级 ≤ 三级 的依赖约束 */
export function setWidth(index, value) {
  const w = [...store.scenario.widths]
  w[index] = Math.round(value)
  for (let i = index; i > 0; i--) w[i - 1] = Math.min(w[i - 1], w[i])
  for (let i = index; i < w.length - 1; i++) w[i + 1] = Math.max(w[i + 1], w[i])
  store.scenario.widths = w.map((v) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, v)))
  engineRef.value?.setWidths(store.scenario.widths)
}

export const widthBounds = computed(() =>
  store.scenario.widths.map((w, i) => ({
    min: i === 0 ? MIN_WIDTH : store.scenario.widths[i - 1],
    max: i === store.scenario.widths.length - 1 ? MAX_WIDTH : store.scenario.widths[i + 1]
  }))
)

export const levelMeta = LEVELS

// 引擎实例由画布组件注册
const engineRef = { value: null }
export function registerEngine(e) {
  engineRef.value = e
}
export function getEngine() {
  return engineRef.value
}

export function regenerate(seedInput) {
  store.seedInput = seedInput
  store.scenario = generateScenario(seedInput)
  store.conflicts = []
  store.selectedConflict = null
  engineRef.value?.loadScenario(store.scenario)
}

export function resetWidths() {
  store.scenario.widths = [30, 60, 120]
  engineRef.value?.setWidths(store.scenario.widths)
}

/** 序列化完整场景（纯 JSON，可完全复现 —— 功能点 7） */
export function serializeScenario() {
  return JSON.stringify(
    {
      version: 1,
      app: 'corridor-buffer-tool',
      seedInput: store.seedInput,
      fingerprint: fp.value,
      scenario: store.scenario,
      exportMeta: store.exportMeta
    },
    null,
    2
  )
}

export function loadScenarioJson(text) {
  const obj = JSON.parse(text)
  if (!obj.scenario || !Array.isArray(obj.scenario.corridor)) {
    throw new Error('场景文件格式不正确')
  }
  store.seedInput = obj.seedInput || String(obj.scenario.seed)
  store.scenario = obj.scenario
  if (obj.exportMeta) Object.assign(store.exportMeta, obj.exportMeta)
  store.conflicts = []
  store.selectedConflict = null
  engineRef.value?.loadScenario(store.scenario)
}
