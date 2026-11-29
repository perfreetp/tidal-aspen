<template>
  <section class="card conflict-card">
    <div class="conflict-head" @click="open = !open">
      <h3>⑧ 叠压冲突清单（{{ store.conflicts.length }}）</h3>
      <span class="fold">{{ open ? '▾ 收起' : '▸ 展开' }}</span>
    </div>
    <div v-show="open" class="conflict-body">
      <div class="filter-row">
        <button
          v-for="f in filters"
          :key="f.key"
          :class="{ active: filter === f.key }"
          @click="filter = f.key"
        >
          {{ f.label }} {{ countOf(f.key) }}
        </button>
      </div>
      <div v-if="!filtered.length" class="empty">当前筛选条件下没有冲突</div>
      <div class="conflict-list">
        <div
          v-for="(c, idx) in filtered"
          :key="c.id"
          class="conflict-item"
          :class="{ selected: store.selectedConflict === c.id, [c.type]: true }"
          @click="locate(c)"
        >
          <span class="idx">{{ idx + 1 }}</span>
          <div class="ci-main">
            <div class="ci-title">
              <span class="tag" :class="c.type">{{ typeName(c.type) }}</span>
              {{ c.title }}
            </div>
            <div class="ci-detail">{{ c.detail }}</div>
          </div>
          <span class="area">{{ Math.round(c.area) }} m²</span>
          <span class="go">定位 ➜</span>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup>
import { ref, computed } from 'vue'
import { store, getEngine } from '../store.js'

const open = ref(true)
const filter = ref('all')
const filters = [
  { key: 'all', label: '全部' },
  { key: 'patch', label: '斑块叠压' },
  { key: 'road', label: '道路叠压' },
  { key: 'outside', label: '越界' }
]

const filtered = computed(() =>
  filter.value === 'all' ? store.conflicts : store.conflicts.filter((c) => c.type === filter.value)
)
function countOf(key) {
  return key === 'all' ? store.conflicts.length : store.conflicts.filter((c) => c.type === key).length
}
function typeName(t) {
  return { patch: '斑块', road: '道路', outside: '越界' }[t] || t
}
function locate(c) {
  store.selectedConflict = c.id
  getEngine()?.locate(c.id)
}
</script>
