<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Snippet, SnippetLanguage } from '@shared/types'
import { LANGUAGE_OPTIONS } from '../utils/languages'

/**
 * 片段列表 —— 左侧筛选栏 + 图样索引列表
 *
 * 思路：筛选完全在渲染层做（数据量小，无需 IPC）。
 * 组件只负责「选谁」：点击列表项向上抛 select，由父级接管编辑态，
 * 避免列表与表单互相持有对方状态。
 */

const props = defineProps<{
  snippets: Snippet[]
  editingId: string | null
}>()

const emit = defineEmits<{ select: [snippet: Snippet] }>()

// —— 筛选状态 ——
const filterText = ref('')
const filterLang = ref<SnippetLanguage | 'all'>('all')
const filterTag = ref<string>('all')
const filterInput = ref<HTMLInputElement | null>(null)

/** 全部标签集合（用于标签筛选下拉） */
const allTags = computed(() =>
  Array.from(new Set(props.snippets.flatMap((s) => s.tags))).sort()
)

/** 是否有任何筛选条件生效（决定「清除筛选」是否出现） */
const filterActive = computed(
  () =>
    filterText.value.trim() !== '' ||
    filterLang.value !== 'all' ||
    filterTag.value !== 'all'
)

// 选中的标签在数据变更后可能已不存在：回到「全部标签」，避免静默空列表
watch(allTags, (tags) => {
  if (filterTag.value !== 'all' && !tags.includes(filterTag.value)) {
    filterTag.value = 'all'
  }
})

/**
 * 过滤后的列表：按语言、标签、关键字三重过滤，再按「置顶优先 → updatedAt 降序」排序。
 * 排序口径必须与搜索面板（shared/search 的 compareDefault）一致，
 * 否则同一个片段在两处窗口里的位置不一样，用户会以为置顶没生效。
 */
const filtered = computed(() => {
  const q = filterText.value.trim().toLowerCase()
  return props.snippets
    .filter((s) => {
      if (filterLang.value !== 'all' && s.language !== filterLang.value) return false
      if (filterTag.value !== 'all' && !s.tags.includes(filterTag.value)) return false
      if (q) {
        const hit =
          s.title.toLowerCase().includes(q) ||
          s.tags.some((t) => t.toLowerCase().includes(q)) ||
          (s.description ?? '').toLowerCase().includes(q) ||
          s.content.toLowerCase().includes(q)
        if (!hit) return false
      }
      return true
    })
    .sort((a, b) => {
      const pinDiff = Number(b.pinned === true) - Number(a.pinned === true)
      return pinDiff || b.updatedAt - a.updatedAt
    })
})

function clearFilters(): void {
  filterText.value = ''
  filterLang.value = 'all'
  filterTag.value = 'all'
}

/** 供管理窗 Ctrl+F 聚焦筛选框 */
function focusFilter(): void {
  filterInput.value?.focus()
  filterInput.value?.select()
}

defineExpose({ focusFilter })

/** 图样索引序号：01、02… */
function pad(n: number): string {
  return String(n).padStart(2, '0')
}
</script>

<template>
  <aside class="manager__side" aria-label="片段筛选与列表">
    <div class="filter">
      <input
        ref="filterInput"
        v-model="filterText"
        class="filter__input"
        type="text"
        placeholder="搜索过滤…（Ctrl+F）"
        aria-label="按关键字过滤片段"
        spellcheck="false"
        autocomplete="off"
      />
      <div class="filter__row">
        <select v-model="filterLang" class="filter__select" aria-label="按语言筛选">
          <option value="all">全部语言</option>
          <option v-for="l in LANGUAGE_OPTIONS" :key="l.value" :value="l.value">
            {{ l.label }}
          </option>
        </select>
        <select
          v-model="filterTag"
          class="filter__select"
          aria-label="按标签筛选"
          :disabled="!allTags.length"
        >
          <option value="all">全部标签</option>
          <option v-for="t in allTags" :key="t" :value="t">{{ t }}</option>
        </select>
      </div>
      <button
        v-if="filterActive"
        type="button"
        class="filter__clear"
        @click="clearFilters"
      >
        清除筛选
      </button>
    </div>

    <ul class="manager__list" aria-label="片段列表">
      <li v-for="(s, i) in filtered" :key="s.id" class="manager__item-wrap">
        <button
          type="button"
          class="manager__item"
          :class="{ 'is-active': s.id === props.editingId }"
          :aria-current="s.id === props.editingId ? 'true' : undefined"
          @click="emit('select', s)"
        >
          <span class="manager__item-index" aria-hidden="true">{{ pad(i + 1) }}</span>
          <span class="manager__item-main">
            <span class="manager__item-title">
              <span v-if="s.pinned" class="pin"
                ><i class="pin-mark" aria-hidden="true"></i>置顶</span
              >{{ s.title }}
            </span>
            <span class="manager__item-meta">
              <span class="token token--lang">{{ s.language }}</span>
              <span v-for="t in s.tags" :key="t" class="token token--tag">{{ t }}</span>
            </span>
          </span>
        </button>
      </li>
      <li v-if="!filtered.length" class="manager__empty">
        <template v-if="props.snippets.length">
          <p v-if="filterText.trim()">没有匹配「{{ filterText.trim() }}」的片段</p>
          <p v-else>当前筛选条件下没有片段</p>
          <button type="button" class="btn btn--sm" @click="clearFilters">
            清除筛选
          </button>
        </template>
        <template v-else>
          <p>还没有片段</p>
          <p class="manager__empty-hint">点击右上角「+ 新建」添加第一个片段</p>
        </template>
      </li>
    </ul>
  </aside>
</template>

<style scoped>
.manager__side {
  width: 320px;
  flex: none;
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--rule);
  background: var(--sheet);
  min-height: 0;
}
.filter {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-bottom: 1px solid var(--rule);
}
.filter__input,
.filter__select {
  width: 100%;
  padding: 7px 9px;
  font-size: 13px;
  color: var(--ink);
  background: var(--sheet);
  border: 1px solid var(--rule);
  border-radius: var(--radius);
  transition:
    border-color 120ms ease,
    box-shadow 120ms ease;
}
.filter__input:focus,
.filter__select:focus {
  border-color: var(--blue);
  box-shadow: 0 0 0 2px var(--blue-ring);
  outline: none;
}
.filter__select:disabled {
  opacity: 0.55;
}
.filter__row {
  display: flex;
  gap: 8px;
}
.filter__row .filter__select {
  flex: 1;
  min-width: 0;
}
.filter__clear {
  align-self: flex-start;
  padding: 0;
  font-size: 12px;
  color: var(--ink-2);
  text-decoration: underline;
  text-underline-offset: 2px;
}
.filter__clear:hover {
  color: var(--ink);
}

.manager__list {
  list-style: none;
  flex: 1;
  overflow-y: auto;
  min-height: 0;
}
.manager__item-wrap {
  display: block;
}
.manager__item {
  width: 100%;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--grid);
  background: transparent;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
  transition: background-color 100ms ease;
}
.manager__item:hover {
  background: var(--sheet-recess);
}
.manager__item.is-active {
  background: var(--blue-soft);
  outline: 1.5px dashed var(--blue);
  outline-offset: -1.5px;
}
.manager__item:focus-visible {
  outline: 2px solid var(--blue);
  outline-offset: -2px;
}
.manager__item-index {
  flex: none;
  width: 24px;
  height: 18px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--mono);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--ink-3);
  border-radius: 2px;
}
.manager__item.is-active .manager__item-index {
  background: var(--blue);
  color: var(--sheet);
}
.manager__item-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.manager__item-title {
  font-size: 14px;
  font-weight: 500;
  line-height: 1.35;
  color: var(--ink);
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  word-break: break-word;
}
.manager__item-meta {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.manager__empty {
  padding: 28px 18px;
  text-align: center;
  color: var(--ink-3);
  font-size: 13px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}
.manager__empty-hint {
  font-size: 12px;
  line-height: 1.5;
}
</style>
