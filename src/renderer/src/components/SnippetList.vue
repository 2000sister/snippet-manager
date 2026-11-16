<script setup lang="ts">
import { ref, computed } from 'vue'
import { SNIPPET_LANGUAGES } from '@shared/types'
import type { Snippet, SnippetLanguage } from '@shared/types'

/**
 * 片段列表 —— 左侧筛选栏 + 列表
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

/** 全部标签集合（用于标签筛选下拉） */
const allTags = computed(() =>
  Array.from(new Set(props.snippets.flatMap((s) => s.tags))).sort()
)

/**
 * 过滤后的列表：按语言、标签、关键字三重过滤，再按「置顶优先 → updatedAt 降序」排序。
 * 排序口径必须与搜索面板（shared/search 的 compareDefault）一致，
 * 否则同一个片段在两处窗口里的位置不一样，用户会以为置顶没生效。
 */
const filtered = computed(() => {
  const q = filterText.value.trim().toLowerCase()
  return props.snippets
    .filter((s) => {
      if (filterLang.value !== 'all' && s.language !== filterLang.value)
        return false
      if (filterTag.value !== 'all' && !s.tags.includes(filterTag.value))
        return false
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
</script>

<template>
  <aside class="manager__side">
    <div class="filter">
      <input
        v-model="filterText"
        class="filter__input"
        placeholder="搜索过滤…"
        spellcheck="false"
      />
      <select v-model="filterLang" class="filter__select">
        <option value="all">全部语言</option>
        <option v-for="l in SNIPPET_LANGUAGES" :key="l" :value="l">{{ l }}</option>
      </select>
      <select
        v-model="filterTag"
        class="filter__select"
        :disabled="!allTags.length"
      >
        <option value="all">全部标签</option>
        <option v-for="t in allTags" :key="t" :value="t">{{ t }}</option>
      </select>
    </div>

    <ul class="manager__list">
      <li
        v-for="s in filtered"
        :key="s.id"
        class="manager__item"
        :class="{ 'is-active': s.id === props.editingId }"
        @click="emit('select', s)"
      >
        <div class="manager__item-title">
          <span v-if="s.pinned" class="pin">置顶</span>
          {{ s.title }}
        </div>
        <div class="manager__item-meta">
          <span class="lang">{{ s.language }}</span>
          <span v-for="t in s.tags" :key="t" class="tag">{{ t }}</span>
        </div>
      </li>
      <li v-if="!filtered.length" class="manager__item-empty">
        无匹配片段
      </li>
    </ul>
  </aside>
</template>

<style scoped>
.manager__side {
  width: 300px;
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--border);
}
.filter {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-bottom: 1px solid var(--border);
}
.filter__input,
.filter__select {
  padding: 8px 10px;
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  border-radius: 6px;
}
.filter__select:disabled {
  opacity: 0.5;
}

.manager__list {
  list-style: none;
  flex: 1;
  overflow-y: auto;
}
.manager__item {
  padding: 10px 14px;
  border-bottom: 1px solid var(--border);
  cursor: pointer;
}
.manager__item.is-active {
  background: var(--accent-soft);
}
.manager__item-title {
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.manager__item-meta {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 4px;
}
.manager__item-empty {
  padding: 20px;
  text-align: center;
  color: var(--text-faint);
}

.lang {
  font-size: 11px;
  color: var(--text-dim);
  background: var(--bg);
  padding: 2px 6px;
  border-radius: 4px;
  font-family: var(--mono);
}
.tag {
  font-size: 11px;
  color: var(--accent);
  background: var(--accent-soft);
  padding: 2px 6px;
  border-radius: 4px;
}
/* 置顶标记：与 .tag 同规格，位置在标题最前，避免被 nowrap 截断 */
.pin {
  font-size: 11px;
  color: var(--accent);
  background: var(--accent-soft);
  padding: 2px 6px;
  border-radius: 4px;
  margin-right: 6px;
  vertical-align: 1px;
}
</style>
