<script setup lang="ts">
import { computed } from 'vue'
import SearchPalette from './views/SearchPalette.vue'
import Manager from './views/Manager.vue'

/**
 * 根视图：按窗口 hash 路由到不同视图。
 * - #/search  → 搜索面板（Spotlight 式快搜窗）
 * - #/manager → 管理窗（完整增删改查）
 * 两个窗口复用同一渲染入口，由主进程加载时指定 hash 区分。
 */
const isManager = computed(() => window.location.hash.includes('manager'))
</script>

<template>
  <Manager v-if="isManager" />
  <SearchPalette v-else />
</template>
