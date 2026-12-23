<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, nextTick, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useSnippetStore } from '../stores/snippets'
import { searchSnippets } from '@shared/search'
import type { SearchResult } from '@shared/types'
import CodeBlock from '../components/CodeBlock.vue'
import { splitMatches } from '../utils/match'

/**
 * 搜索面板（工程图纸式校样浮窗）
 *
 * 交互：输入即过滤 → ↑↓ 选择 → Enter 复制选中片段正文 → Esc 清空搜索 / 关闭 → Ctrl+, 管理窗。
 * 思路：搜索在渲染层内存中完成（全量片段已加载），零 IPC 往返、即时响应。
 * 确认走预览底部的独立状态槽（「已签发」章），不再叠在搜索输入上。
 */

const store = useSnippetStore()
const { snippets } = storeToRefs(store)

const query = ref('')
const selectedIndex = ref(0)
const inputEl = ref<HTMLInputElement | null>(null)
const listEl = ref<HTMLUListElement | null>(null)
/** 已复制片段的标题（用于「已签发」章）；null 表示不显示 */
const copiedTitle = ref<string | null>(null)
/** 复制失败的原因；null 表示不显示 */
const copyError = ref<string | null>(null)
/** 复制后是否保留搜索窗（设置面板可切换，默认 false = 复制即关窗） */
const keepOpen = ref(false)
/** 快捷键说明浮层是否打开 */
const showHelp = ref(false)
/** 每次窗口唤起时重播一次入场动效 */
const entering = ref(false)

let hideTimer: ReturnType<typeof setTimeout> | null = null
let enteringTimer: ReturnType<typeof setTimeout> | null = null
let offShown: (() => void) | null = null
let offChanged: (() => void) | null = null
let copying = false

/** 复制成功后窗口收起的延迟：留给「已签发」章一个可感知的落定时间 */
const HIDE_DELAY_MS = 450

// 过滤结果：有查询走 shared 加权搜索；空查询按「置顶 → 复制次数 → 更新时间」排出常用
const results = computed<SearchResult[]>(() => {
  if (!query.value.trim()) {
    return [...snippets.value]
      .map((snippet) => ({ snippet, score: 0 }))
      .sort((a, b) => {
        const pinDiff =
          Number(b.snippet.pinned === true) - Number(a.snippet.pinned === true)
        if (pinDiff) return pinDiff
        const copyDiff = (b.snippet.copyCount ?? 0) - (a.snippet.copyCount ?? 0)
        return copyDiff || b.snippet.updatedAt - a.snippet.updatedAt
      })
  }
  return searchSnippets(snippets.value, query.value)
})

// 当前选中片段
const selected = computed(() => results.value[selectedIndex.value] ?? null)

const lineCount = computed(() =>
  selected.value ? selected.value.snippet.content.split('\n').length : 0
)
const charCount = computed(() =>
  selected.value ? selected.value.snippet.content.length : 0
)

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
    if (!results.value.length) return
    const el = listEl.value?.children[i] as HTMLElement | undefined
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

/** 把 IPC 报错剥成用户能看懂的业务消息 */
function errorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  return raw.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/, '')
}

/** 复制选中片段正文到剪贴板；成功盖「已签发」章，失败则显示原因并保持窗口 */
async function copySelected(): Promise<void> {
  if (!selected.value || copying) return
  copying = true
  const snippet = selected.value.snippet
  copyError.value = null
  try {
    await window.api.clipboard.copy(snippet.content)
  } catch (err) {
    // 复制失败必须让用户看见，不能静默把窗口留着像是什么都没发生
    copiedTitle.value = null
    copyError.value = `复制失败：${errorMessage(err)}`
    copying = false
    return
  }
  // 复制统计失败不能淹没复制成功这件事：夹在 catch 里，仅留下可排查的告警
  try {
    await store.recordCopy(snippet.id)
  } catch (err) {
    console.warn('[palette] 复制计数写入失败（不影响本次复制）：', err)
  }
  copying = false
  copiedTitle.value = snippet.title
  if (hideTimer) clearTimeout(hideTimer)
  if (keepOpen.value) {
    // 保留窗口：只让「已签发」章自行消失，不清空查询、不隐藏
    hideTimer = setTimeout(() => {
      copiedTitle.value = null
    }, 1800)
    return
  }
  hideTimer = setTimeout(() => {
    window.api.window.hideSearch()
    copiedTitle.value = null
    query.value = ''
  }, HIDE_DELAY_MS)
}

/** 重播一次入场动效（首次挂载与每次快捷键唤起时） */
function replayEnter(): void {
  if (enteringTimer) clearTimeout(enteringTimer)
  entering.value = false
  void nextTick(() => {
    entering.value = true
    enteringTimer = setTimeout(() => {
      entering.value = false
      enteringTimer = null
    }, 200)
  })
}

// —— 鼠标选择防抖：静止的鼠标（或触控板误触）不得抢走键盘选中的那一行 ——
let lastKeyAt = 0
let pointerBase = { x: -1, y: -1 }

function onItemMouseMove(e: MouseEvent, i: number): void {
  if (pointerBase.x < 0) {
    pointerBase = { x: e.clientX, y: e.clientY }
    return
  }
  if (Math.hypot(e.clientX - pointerBase.x, e.clientY - pointerBase.y) < 4) return
  pointerBase = { x: e.clientX, y: e.clientY }
  // 键盘刚操作过：300ms 内忽略鼠标移动，避免回车复制到被指针顺走的那一行
  if (Date.now() - lastKeyAt < 300) return
  if (i !== selectedIndex.value) selectedIndex.value = i
}

function onPick(i: number): void {
  selectedIndex.value = i
  void copySelected()
}

/** 高亮查询命中（标题用） */
function matchParts(text: string): { text: string; hit: boolean }[] {
  return splitMatches(text, query.value)
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** 键盘导航：↑↓ 选择、Enter 复制、Esc 清空/关闭、Ctrl+, 打开管理窗 */
function onKeydown(e: KeyboardEvent): void {
  // 中文等 IME 组合态下，Enter 用于确认候选词，不能被当成"复制并关窗"
  if (e.isComposing) return
  lastKeyAt = Date.now()
  if (showHelp.value) {
    if (e.key === 'Escape' || e.key === 'Enter') {
      e.preventDefault()
      closeHelp()
    }
    return
  }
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
      void copySelected()
      break
    case 'Escape':
      if (query.value) {
        query.value = ''
        nextTick(() => inputEl.value?.focus())
      } else {
        window.api.window.hideSearch()
      }
      break
    case ',':
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        window.api.window.showManager()
      }
      break
  }
}

function clearQuery(): void {
  query.value = ''
  nextTick(() => inputEl.value?.focus())
}

/** 打开 / 关闭快捷键说明，并把焦点还给搜索框 */
function toggleHelp(): void {
  showHelp.value = !showHelp.value
  if (!showHelp.value) nextTick(() => inputEl.value?.focus())
}

function closeHelp(): void {
  if (!showHelp.value) return
  showHelp.value = false
  nextTick(() => inputEl.value?.focus())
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
    copiedTitle.value = null
    copyError.value = null
    showHelp.value = false
    // 用户可能刚在管理窗改过该开关，每次唤起重新读一次
    void loadKeepOpen()
    replayEnter()
    nextTick(() => inputEl.value?.focus())
  })
  // 监听数据变更（其他窗口增删改后），保持搜索结果同步
  offChanged = window.api.on('snippets:changed', () => {
    store.load()
  })
  // 键盘监听挂在 window 级：焦点离开输入框后（点过列表/预览区）↑↓/Enter/Esc 仍然可用
  window.addEventListener('keydown', onKeydown)
  replayEnter()
  nextTick(() => inputEl.value?.focus())
})

onBeforeUnmount(() => {
  offShown?.()
  offChanged?.()
  window.removeEventListener('keydown', onKeydown)
  if (hideTimer) clearTimeout(hideTimer)
  if (enteringTimer) clearTimeout(enteringTimer)
})
</script>

<template>
  <div class="palette" :class="{ 'is-entering': entering }">
    <header class="palette__search">
      <svg class="palette__icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path
          fill="currentColor"
          d="M9.5 3A6.5 6.5 0 1 0 14 14.9l5.3 5.3a1 1 0 0 0 1.4-1.4l-5.3-5.3A6.5 6.5 0 0 0 9.5 3zm0 2a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9z"
        />
      </svg>
      <input
        ref="inputEl"
        v-model="query"
        class="palette__input"
        type="text"
        role="combobox"
        aria-label="搜索片段"
        aria-autocomplete="list"
        :aria-expanded="results.length > 0"
        :aria-controls="results.length ? 'palette-list' : undefined"
        :aria-activedescendant="results.length ? `palette-opt-${selectedIndex}` : undefined"
        placeholder="搜索片段…"
        spellcheck="false"
        autocomplete="off"
      />
      <span class="palette__search-hint">Enter 复制 · Esc 关闭</span>
    </header>

    <div class="palette__body">
      <template v-if="results.length">
        <div class="palette__list-col">
          <div v-if="!query.trim()" class="palette__list-head">常用 · 按复制次数</div>
          <ul
            id="palette-list"
            ref="listEl"
            class="palette__list"
            role="listbox"
            aria-label="片段列表"
          >
            <li
              v-for="(r, i) in results"
              :id="`palette-opt-${i}`"
              :key="r.snippet.id"
              class="palette__item"
              :class="{ 'is-active': i === selectedIndex }"
              role="option"
              :aria-selected="i === selectedIndex"
              @mousemove="onItemMouseMove($event, i)"
              @click="onPick(i)"
            >
              <span class="palette__index" aria-hidden="true">{{ pad(i + 1) }}</span>
              <span class="palette__main">
                <span class="palette__title">
                  <span v-if="r.snippet.pinned" class="pin"
                    ><i class="pin-mark" aria-hidden="true"></i>置顶</span
                  >
                  <template v-for="(seg, si) in matchParts(r.snippet.title)" :key="si">
                    <mark v-if="seg.hit">{{ seg.text }}</mark>
                    <template v-else>{{ seg.text }}</template>
                  </template>
                </span>
                <span class="palette__meta">
                  <span class="token token--lang">{{ r.snippet.language }}</span>
                  <span v-for="t in r.snippet.tags" :key="t" class="token token--tag">{{
                    t
                  }}</span>
                </span>
              </span>
            </li>
          </ul>
        </div>

        <section v-if="selected" class="palette__preview" aria-label="预览">
          <div class="preview__head">
            <h2 class="preview__title">
              <span v-if="selected.snippet.pinned" class="pin"
                ><i class="pin-mark" aria-hidden="true"></i>置顶</span
              >{{ selected.snippet.title }}
            </h2>
            <p v-if="selected.snippet.description" class="preview__desc">
              {{ selected.snippet.description }}
            </p>
          </div>

          <div class="preview__field">
            <div class="preview__sheet">
              <CodeBlock
                :code="selected.snippet.content"
                :language="selected.snippet.language"
              />
            </div>
            <div class="preview__dim" aria-hidden="true">
              <span class="preview__dim-label">{{ lineCount }} 行</span>
            </div>
          </div>

          <div class="preview__foot">
            <p v-if="copyError" class="copy-error" role="alert">{{ copyError }}</p>
            <dl class="title-block" aria-label="标题栏">
              <div class="title-block__cell">
                <dt>标题</dt>
                <dd>{{ selected.snippet.title }}</dd>
              </div>
              <div class="title-block__cell">
                <dt>语言</dt>
                <dd>{{ selected.snippet.language }}</dd>
              </div>
              <div class="title-block__cell">
                <dt>行数</dt>
                <dd>{{ lineCount }}</dd>
              </div>
              <div class="title-block__cell">
                <dt>说明</dt>
                <dd>{{ selected.snippet.description || '—' }}</dd>
              </div>
              <div class="title-block__cell">
                <dt>字符</dt>
                <dd>{{ charCount }}</dd>
              </div>
              <div class="title-block__cell">
                <dt>已复制</dt>
                <dd>{{ selected.snippet.copyCount ?? 0 }}</dd>
              </div>
            </dl>
          </div>
        </section>
      </template>

      <div v-else class="palette__empty">
        <template v-if="snippets.length">
          <p>没有匹配「{{ query.trim() }}」的片段</p>
          <button type="button" class="btn btn--sm" @click="clearQuery">清除搜索</button>
        </template>
        <template v-else>
          <p>还没有片段</p>
          <p class="palette__empty-hint">
            按 <kbd>Ctrl</kbd>+<kbd>,</kbd> 打开管理窗，添加第一个片段
          </p>
        </template>
      </div>
    </div>

    <footer class="palette__foot">
      <div class="palette__hints">
        <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
        <span><kbd>Enter</kbd> 复制</span>
        <span><kbd>Esc</kbd> {{ query.trim() ? '清空搜索' : '关闭' }}</span>
        <span><kbd>Ctrl</kbd><kbd>,</kbd> 管理</span>
      </div>
      <div class="palette__stamp-slot" role="status" aria-live="polite">
        <span v-if="copiedTitle" class="stamp" :aria-label="`已签发：${copiedTitle}`">
          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
            <path
              d="M3 8.5l3.2 3.2L13 4.8"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <span class="stamp__text">已签发</span>
        </span>
      </div>
      <button
        type="button"
        class="palette__help-btn"
        aria-label="快捷键说明"
        title="快捷键说明"
        @click="toggleHelp"
      >
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.3" />
          <path
            d="M6.2 6.2a1.9 1.9 0 1 1 3 1.5c-.7.5-1.2.9-1.2 1.7"
            fill="none"
            stroke="currentColor"
            stroke-width="1.3"
            stroke-linecap="round"
          />
          <circle cx="8" cy="11.6" r="0.8" fill="currentColor" />
        </svg>
      </button>
    </footer>

    <div v-if="showHelp" class="palette__help-mask" @click.self="closeHelp">
      <div class="palette__help" role="dialog" aria-label="快捷键说明">
        <div class="palette__help-head">
          <h2>快捷键</h2>
          <button
            type="button"
            class="palette__help-close"
            aria-label="关闭快捷键说明"
            @click="closeHelp"
          >
            <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
              <path
                d="M3.5 3.5l9 9m0-9l-9 9"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                stroke-linecap="round"
              />
            </svg>
          </button>
        </div>
        <dl class="shortcuts">
          <div>
            <dt><kbd>↑</kbd><kbd>↓</kbd></dt>
            <dd>在结果之间移动</dd>
          </div>
          <div>
            <dt><kbd>Enter</kbd></dt>
            <dd>复制当前选中片段并收起窗口</dd>
          </div>
          <div>
            <dt><kbd>Esc</kbd></dt>
            <dd>先清空搜索，再按一次关闭窗口</dd>
          </div>
          <div>
            <dt><kbd>Ctrl</kbd><kbd>,</kbd></dt>
            <dd>打开管理窗</dd>
          </div>
          <div>
            <dt><span class="shortcuts__text">鼠标点击</span></dt>
            <dd>复制被点击的片段</dd>
          </div>
        </dl>
        <p class="palette__help-note">
          管理窗里还有：Ctrl+S 保存、Ctrl+N 新建、Ctrl+F 筛选、Delete 删除。
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.palette {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--sheet);
  border-radius: var(--radius);
  border: 1px solid rgba(22, 24, 28, 0.14);
  box-shadow: var(--shadow-panel);
  overflow: hidden;
  position: relative;
}
.palette.is-entering {
  animation: sheet-in 140ms ease-out both;
}

.palette__search {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 56px;
  padding: 0 16px;
  border-bottom: 1px solid var(--rule);
  background: var(--sheet);
}
/* 焦点用整圈蓝图蓝框标在搜索行上（不做单侧条） */
.palette__search:focus-within {
  box-shadow: inset 0 0 0 2px var(--blue);
}
.palette__icon {
  color: var(--ink-2);
  flex-shrink: 0;
}
.palette__input {
  flex: 1;
  min-width: 0;
  font-family: var(--mono);
  font-size: 22px;
  font-weight: 500;
  line-height: 1.2;
  color: var(--ink);
  caret-color: var(--blue);
}
/* 焦点由搜索行的整圈蓝框表示，输入框本身不再画方框 */
.palette__input:focus-visible {
  outline: none;
}
.palette__search-hint {
  flex: none;
  font-family: var(--mono);
  font-size: 12px;
  color: var(--ink-3);
  white-space: nowrap;
}

.palette__body {
  flex: 1;
  display: flex;
  min-height: 0;
}

.palette__list-col {
  width: 320px;
  flex: none;
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--rule);
  min-height: 0;
}
.palette__list-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px 6px;
  font-family: var(--mono);
  font-size: 12px;
  color: var(--ink-3);
  letter-spacing: 0.04em;
}
.palette__list-head::after {
  content: '';
  flex: 1;
  height: 1px;
  background: var(--grid);
}
.palette__list {
  list-style: none;
  flex: 1;
  overflow-y: auto;
  min-height: 0;
}
.palette__item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 9px 12px;
  border-bottom: 1px solid var(--grid);
  cursor: pointer;
  transition: background-color 100ms ease;
}
.palette__item:hover:not(.is-active) {
  background: var(--sheet-recess);
}
/* 选中态：1.5px 蓝图蓝虚线全框 + 浅底（完整边框，不是单侧条），不推动任何元素 */
.palette__item.is-active {
  background: var(--blue-soft);
  outline: 1.5px dashed var(--blue);
  outline-offset: -1.5px;
}
.palette__index {
  flex: none;
  width: 24px;
  height: 18px;
  margin-top: 1px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--mono);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--ink-3);
  border-radius: 2px;
}
.palette__item.is-active .palette__index {
  background: var(--blue);
  color: var(--sheet);
}
.palette__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.palette__title {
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
.palette__meta {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.palette__empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 24px;
  color: var(--ink-3);
  font-size: 14px;
  text-align: center;
}
.palette__empty-hint {
  font-size: 12px;
  line-height: 1.6;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex-wrap: wrap;
  justify-content: center;
}
.palette__empty kbd {
  font-family: var(--mono);
  font-size: 12px;
  color: var(--ink-2);
  background: var(--sheet-recess);
  border: 1px solid var(--rule);
  border-radius: 2px;
  padding: 0 4px;
  line-height: 16px;
}

.palette__preview {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px 10px;
  overflow: hidden;
}
.preview__head {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.preview__title {
  font-size: 16px;
  font-weight: 600;
  line-height: 1.35;
  color: var(--ink);
  word-break: break-word;
}
.preview__desc {
  font-size: 12px;
  line-height: 1.45;
  color: var(--ink-2);
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.preview__foot {
  flex: none;
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.copy-error {
  padding: 6px 9px;
  font-size: 13px;
  line-height: 1.45;
  color: var(--danger);
  background: var(--danger-soft);
  border: 1px solid rgba(179, 38, 30, 0.3);
  border-radius: var(--radius);
  word-break: break-word;
  animation: fade-in 150ms ease-out both;
}
/* 标题栏：图纸式的墨线表格，贴在预览左下角；无底色无圆角，不是嵌在卡片里的卡片 */
.title-block {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  border-top: 1px solid var(--ink-2);
  border-left: 1px solid var(--ink-2);
  font-family: var(--mono);
  font-size: 12px;
  line-height: 1.25;
}
.title-block__cell {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  padding: 2px 6px;
  border-right: 1px solid var(--ink-2);
  border-bottom: 1px solid var(--ink-2);
}
.title-block dt {
  color: var(--ink-3);
}
.title-block dd {
  color: var(--ink);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* 代码纸面 + 右侧竖向尺寸标注（「N 行」） */
.preview__field {
  flex: 0 1 auto;
  min-height: 0;
  display: flex;
  gap: 8px;
}
.preview__sheet {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: auto;
  border: 1px solid var(--grid);
  border-radius: 2px;
  padding: 12px 12px 10px;
  background: var(--sheet);
}
.preview__dim {
  position: relative;
  flex: none;
  width: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.preview__dim::before {
  content: '';
  position: absolute;
  left: 50%;
  top: 0;
  bottom: 0;
  width: 1px;
  background: var(--rule);
}
.preview__dim::after {
  content: '';
  position: absolute;
  left: calc(50% - 4px);
  top: 0;
  bottom: 0;
  width: 9px;
  border-top: 1px solid var(--rule);
  border-bottom: 1px solid var(--rule);
}
.preview__dim-label {
  position: relative;
  z-index: 1;
  padding: 2px 0;
  font-family: var(--mono);
  font-size: 12px;
  color: var(--ink-3);
  background: var(--sheet);
  white-space: nowrap;
}
.stamp {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  padding: 1px 8px;
  font-family: var(--mono);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.06em;
  color: var(--blue);
  background: var(--sheet);
  border: 2px solid currentColor;
  border-radius: 2px;
  transform: rotate(-2deg);
  animation: stamp-land 400ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
.stamp__text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.stamp svg {
  flex: none;
}

.palette__foot {
  flex: none;
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 7px 14px;
  border-top: 1px solid var(--rule);
  background: var(--sheet);
  font-size: 12px;
  color: var(--ink-3);
}
.palette__hints {
  flex: 1;
  min-width: 0;
  display: flex;
  gap: 14px;
  flex-wrap: wrap;
}
.palette__hints kbd,
.shortcuts kbd {
  display: inline-block;
  padding: 0 4px;
  font-family: var(--mono);
  font-size: 12px;
  line-height: 16px;
  color: var(--ink-2);
  background: var(--sheet-recess);
  border: 1px solid var(--rule);
  border-radius: 2px;
}
.palette__hints kbd + kbd {
  margin-left: 3px;
}
/* 签发章槽：页脚右侧固定宽度，盖章落下时不让页脚提示回流 */
.palette__stamp-slot {
  flex: none;
  min-width: 88px;
  min-height: 24px;
  display: flex;
  align-items: center;
  justify-content: flex-end;
}
.palette__help-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  color: var(--ink-2);
  border: 1px solid var(--rule);
  border-radius: 2px;
  background: var(--sheet);
  transition: background-color 120ms ease;
}
.palette__help-btn:hover {
  background: var(--sheet-recess);
  color: var(--ink);
}

.palette__help-mask {
  position: absolute;
  inset: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(250, 250, 247, 0.94);
  animation: fade-in 140ms ease-out both;
}
.palette__help {
  width: 420px;
  max-width: calc(100% - 32px);
  padding: 16px 18px;
  border: 1px solid var(--rule);
  border-radius: var(--radius);
  background: var(--sheet);
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.12);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.palette__help-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.palette__help-head h2 {
  font-size: 14px;
  font-weight: 600;
}
.palette__help-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  color: var(--ink-2);
  border-radius: 2px;
}
.palette__help-close:hover {
  background: var(--sheet-recess);
  color: var(--ink);
}
.shortcuts {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.shortcuts > div {
  display: flex;
  align-items: baseline;
  gap: 12px;
}
.shortcuts dt {
  flex: none;
  min-width: 92px;
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}
.shortcuts__text {
  font-size: 12px;
  color: var(--ink-2);
}
.shortcuts dd {
  font-size: 13px;
  color: var(--ink-2);
}
.palette__help-note {
  border-top: 1px solid var(--rule);
  padding-top: 8px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--ink-3);
}
</style>
