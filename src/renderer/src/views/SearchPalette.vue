<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, nextTick, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useSnippetStore } from '../stores/snippets'
import { searchSnippets } from '@shared/search'
import CodeBlock from '../components/CodeBlock.vue'

/**
 * 搜索面板（Spotlight 式快搜窗）
 *
 * 交互：输入即过滤 → ↑↓ 选择 → Enter 复制选中片段正文 → Esc 关闭 → Ctrl+, 管理窗。
 * 思路：搜索在渲染层内存中完成（全量片段已加载），零 IPC 往返、即时响应。
 */

const store = useSnippetStore()
const { snippets } = storeToRefs(store)

const query = ref('')
const selectedIndex = ref(0)
const inputEl = ref<HTMLInputElement | null>(null)
const listRef = ref<HTMLUListElement | null>(null)
const copied = ref<string | null>(null)
/** 复制后是否保留搜索窗（设置面板可切换，默认 false = 复制即关窗） */
const keepOpen = ref(false)
let hideTimer: ReturnType<typeof setTimeout> | null = null
let offShown: (() => void) | null = null
let offChanged: (() => void) | null = null

// 过滤结果：复用 shared 加权搜索算法
const results = computed(() => searchSnippets(snippets.value, query.value))

// 当前选中片段
const selected = computed(() => results.value[selectedIndex.value] ?? null)

// 查询变化时重置选中到首项
watch(query, () => {
  selectedIndex.value = 0
})

// 结果收缩收口：数据变更重载后列表可能变短，索引需回到合法范围
watch(results, (list) => {
  const last = list.length - 1
  if (selectedIndex.value > last) selectedIndex.value = Math.max(0, last)
})

// 选中项滚动跟随（block: nearest 保证已可见时不跳动）
watch(selectedIndex, (i) => {
  nextTick(() => {
    // 空态占位项不是片段，只有存在结果时才滚动
    if (!results.value.length) return
    const el = listRef.value?.children[i] as HTMLElement | undefined
    el?.scrollIntoView({ block: 'nearest' })
  })
})

/** 读取「复制后保留窗口」设置；失败保持默认（关窗），不影响核心复制流程 */
async function loadKeepOpen(): Promise<void> {
  try {
    keepOpen.value = (await window.api.settings.get()).keepOpenAfterCopy
  } catch {
    keepOpen.value = false
  }
}

/** 复制选中片段正文到剪贴板，短暂提示后隐藏窗口 */
async function copySelected(): Promise<void> {
  if (!selected.value) return
  await window.api.clipboard.copy(selected.value.snippet.content)
  // 复制统计失败不能淹没复制成功这件事：夹在 catch 里，仅留下可排查的告警
  try {
    await store.recordCopy(selected.value.snippet.id)
  } catch (err) {
    console.warn('[palette] 复制计数写入失败（不影响本次复制）：', err)
  }
  copied.value = selected.value.snippet.title
  if (hideTimer) clearTimeout(hideTimer)
  if (keepOpen.value) {
    // 保留窗口：只让「已复制」提示自行消失，不清空查询、不隐藏
    hideTimer = setTimeout(() => {
      copied.value = null
    }, 1500)
    return
  }
  hideTimer = setTimeout(() => {
    window.api.window.hideSearch()
    copied.value = null
    query.value = ''
  }, 320)
}

/** 键盘导航：↑↓ 选择、Enter 复制、Esc 关闭、Ctrl+, 打开管理窗 */
function onKeydown(e: KeyboardEvent): void {
  // 中文等 IME 组合态下，Enter 用于确认候选词，不能被当成"复制并关窗"
  if (e.isComposing) return
  switch (e.key) {
    case 'ArrowDown':
      e.preventDefault()
      selectedIndex.value = Math.max(
        0,
        Math.min(selectedIndex.value + 1, results.value.length - 1)
      )
      break
    case 'ArrowUp':
      e.preventDefault()
      selectedIndex.value = Math.max(selectedIndex.value - 1, 0)
      break
    case 'Enter':
      e.preventDefault()
      copySelected()
      break
    case 'Escape':
      window.api.window.hideSearch()
      break
    case ',':
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        window.api.window.showManager()
      }
      break
  }
}

onMounted(async () => {
  await store.load()
  await loadKeepOpen()
  // 监听主进程的窗口唤起事件：清空输入并聚焦
  offShown = window.api.on('search:shown', () => {
    // 上次复制后的隐藏定时器必须作废，否则再次唤起会被它打断
    if (hideTimer) {
      clearTimeout(hideTimer)
      hideTimer = null
    }
    query.value = ''
    selectedIndex.value = 0
    copied.value = null
    // 用户可能刚在管理窗改过该开关，每次唤起重新读一次
    void loadKeepOpen()
    nextTick(() => inputEl.value?.focus())
  })
  // 监听数据变更（其他窗口增删改后），保持搜索结果同步
  offChanged = window.api.on('snippets:changed', () => {
    store.load()
  })
  // 键盘监听挂在 window 级：焦点离开输入框后（点过列表/预览区）↑↓/Enter/Esc 仍然可用
  window.addEventListener('keydown', onKeydown)
  nextTick(() => inputEl.value?.focus())
})

onBeforeUnmount(() => {
  offShown?.()
  offChanged?.()
  window.removeEventListener('keydown', onKeydown)
  if (hideTimer) clearTimeout(hideTimer)
})
</script>

<template>
  <div class="palette">
    <div class="palette__search">
      <svg class="palette__icon" viewBox="0 0 24 24" width="18" height="18">
        <path
          fill="currentColor"
          d="M9.5 3A6.5 6.5 0 1 0 14 14.9l5.3 5.3a1 1 0 0 0 1.4-1.4l-5.3-5.3A6.5 6.5 0 0 0 9.5 3zm0 2a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9z"
        />
      </svg>
      <input
        ref="inputEl"
        v-model="query"
        class="palette__input"
        placeholder="搜索代码片段…  回车复制  Esc 关闭"
        spellcheck="false"
      />
      <span v-if="copied" class="palette__toast">已复制：{{ copied }}</span>
    </div>

    <div class="palette__body">
      <ul v-if="results.length" ref="listRef" class="palette__list">
        <li
          v-for="(r, i) in results"
          :key="r.snippet.id"
          class="palette__item"
          :class="{ 'is-active': i === selectedIndex }"
          @mouseenter="selectedIndex = i"
          @click="copySelected"
        >
          <span class="palette__title">
            <span v-if="r.snippet.pinned" class="pin">置顶</span>
            {{ r.snippet.title }}
          </span>
          <div class="palette__meta">
            <span class="palette__lang">{{ r.snippet.language }}</span>
            <span
              v-for="t in r.snippet.tags"
              :key="t"
              class="palette__tag"
            >{{ t }}</span>
          </div>
        </li>
      </ul>
      <div v-else class="palette__empty">
        {{
          snippets.length ? '无匹配片段' : '暂无片段，按 Ctrl+, 打开管理窗添加'
        }}
      </div>

      <div v-if="selected" class="palette__preview">
        <div class="palette__preview-head">
          <strong>
            <span v-if="selected.snippet.pinned" class="pin">置顶</span>
            {{ selected.snippet.title }}
          </strong>
          <span class="palette__lang">{{ selected.snippet.language }}</span>
        </div>
        <CodeBlock
          :code="selected.snippet.content"
          :language="selected.snippet.language"
        />
      </div>
    </div>

    <div class="palette__foot">
      <span><kbd>↑↓</kbd> 选择</span>
      <span><kbd>Enter</kbd> 复制</span>
      <span><kbd>Esc</kbd> 关闭</span>
      <span><kbd>Ctrl</kbd>+<kbd>,</kbd> 管理</span>
    </div>
  </div>
</template>

<style scoped>
.palette {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--bg-elevated);
  border-radius: var(--radius);
  border: 1px solid rgba(0, 0, 0, 0.15);
  overflow: hidden;
}

.palette__search {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--border);
  position: relative;
}
.palette__icon {
  color: var(--text-faint);
  flex-shrink: 0;
}
.palette__input {
  flex: 1;
  font-size: 16px;
}
.palette__toast {
  position: absolute;
  right: 16px;
  color: var(--accent);
  font-size: 12px;
  background: var(--accent-soft);
  padding: 4px 10px;
  border-radius: 6px;
}

.palette__body {
  flex: 1;
  display: flex;
  min-height: 0;
}

.palette__list {
  list-style: none;
  width: 300px;
  overflow-y: auto;
  border-right: 1px solid var(--border);
}
.palette__item {
  padding: 10px 14px;
  border-bottom: 1px solid var(--border);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.palette__item.is-active {
  background: var(--accent-soft);
}
.palette__title {
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.palette__meta {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.palette__lang {
  font-size: 11px;
  color: var(--text-dim);
  background: var(--bg);
  padding: 2px 6px;
  border-radius: 4px;
  font-family: var(--mono);
}
.palette__tag {
  font-size: 11px;
  color: var(--accent);
  background: var(--accent-soft);
  padding: 2px 6px;
  border-radius: 4px;
}
/* 置顶标记：与 .palette__tag 同规格但用强调色底，和标签区分开 */
.pin {
  font-size: 11px;
  color: var(--accent);
  background: var(--accent-soft);
  padding: 2px 6px;
  border-radius: 4px;
  margin-right: 6px;
  vertical-align: 1px;
}

.palette__empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-faint);
}

.palette__preview {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 12px 14px;
  gap: 8px;
  overflow: hidden;
}
.palette__preview-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.palette__preview-head strong {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.palette__preview :deep(.code-block) {
  flex: 1;
  min-height: 0;
}

.palette__foot {
  display: flex;
  gap: 16px;
  padding: 8px 16px;
  border-top: 1px solid var(--border);
  font-size: 12px;
  color: var(--text-faint);
}
.palette__foot kbd {
  font-family: var(--mono);
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 1px 5px;
  font-size: 11px;
}
</style>
