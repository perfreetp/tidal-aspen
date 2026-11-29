<template>
  <div class="map-wrap" ref="wrapRef">
    <canvas ref="canvasRef" class="map-canvas" resize></canvas>
    <div class="map-toolbar">
      <button
        v-for="t in tools"
        :key="t.key"
        :class="{ active: store.tool === t.key }"
        :title="t.tip"
        @click="setTool(t.key)"
      >
        <span class="ico">{{ t.ico }}</span>{{ t.label }}
      </button>
      <span class="divider"></span>
      <button title="复位视图" @click="fit">⤢ 全图</button>
    </div>
    <div class="map-hint">{{ hint }}</div>
  </div>
</template>

<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { CorridorEngine } from '../engine/engine.js'
import { store, registerEngine } from '../store.js'

const wrapRef = ref(null)
const canvasRef = ref(null)
let engine = null
let ro = null

const tools = [
  { key: 'select', label: '编辑', ico: '✥', tip: '拖动橙色节点改廊道；双击空白处加节点，双击节点删除' },
  { key: 'cut', label: '手裁', ico: '✂', tip: '点击缓冲带任意位置，按该处生成裁剪范围并裁掉' },
  { key: 'pan', label: '平移', ico: '✋', tip: '拖动画布平移，滚轮缩放' }
]

const hint = ref('拖动橙色节点修改廊道中线，缓冲带自动重生成；滚轮缩放')

function setTool(t) {
  store.tool = t
  engine?.setTool(t)
  hint.value = tools.find((x) => x.key === t)?.tip || ''
}

function fit() {
  engine?.fitView()
}

onMounted(() => {
  engine = new CorridorEngine(canvasRef.value, store.scenario, (ev) => {
    if (ev.kind === 'light') {
      store.stats = ev.stats
      store.stones = ev.stones
    } else if (ev.kind === 'heavy') {
      store.conflicts = ev.conflicts
    }
  })
  registerEngine(engine)
  engine.setShowResistance(store.showResistance)

  ro = new ResizeObserver(() => engine?.resize())
  ro.observe(wrapRef.value)
})

watch(
  () => store.showResistance,
  (on) => engine?.setShowResistance(on)
)

watch(
  () => store.layerVisible,
  (lv) => {
    for (const k of Object.keys(lv)) engine?.setLayerVisible(k, lv[k])
  },
  { deep: true }
)

onBeforeUnmount(() => {
  ro?.disconnect()
  engine?.dispose()
})
</script>
