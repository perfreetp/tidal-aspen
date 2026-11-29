<template>
  <div class="app">
    <header class="app-header">
      <div class="brand">
        <span class="logo">🌿</span>
        <div>
          <h1>生态廊道多级缓冲区分析工具</h1>
          <p>30 / 60 / 120 m 分级缓冲 · 叠压核查 · 越界手裁 · 阻力分段 · 可复现成果出图</p>
        </div>
      </div>
      <div class="header-meta">
        <span>种子 <b>{{ store.seedInput }}</b></span>
        <span class="fp">指纹 <b>{{ fp }}</b></span>
      </div>
    </header>

    <main class="app-main">
      <div class="map-column">
        <MapCanvas />
        <div class="bottom-panels">
          <StonePanel />
          <ConflictPanel />
        </div>
      </div>
      <SidePanel />
    </main>

    <transition name="toast">
      <div v-if="ui.toast" class="toast">{{ ui.toast }}</div>
    </transition>
  </div>
</template>

<script setup>
import MapCanvas from './components/MapCanvas.vue'
import SidePanel from './components/SidePanel.vue'
import ConflictPanel from './components/ConflictPanel.vue'
import StonePanel from './components/StonePanel.vue'
import { store, fp } from './store.js'
import { ui } from './ui.js'
</script>
