<template>
  <section class="card">
    <h3>⑥ 踏脚石缓冲级归属（{{ store.stones.length }}）</h3>
    <p class="note">按节点到廊道中线的最短距离自动落入对应缓冲级，中线/宽度变化时实时更新。</p>
    <div class="stone-grid">
      <div
        v-for="st in store.stones"
        :key="st.id"
        class="stone-chip"
        :class="st.inside ? `lv${st.level}` : 'out'"
      >
        <span class="s-name">{{ st.name }}</span>
        <span class="s-dist">{{ st.dist }}m</span>
        <span class="s-level">{{ st.inside ? levelMeta[st.level].name : '缓冲外' }}</span>
      </div>
    </div>
  </section>
</template>

<script setup>
import { store, levelMeta } from '../store.js'
</script>
