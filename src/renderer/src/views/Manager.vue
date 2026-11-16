<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { storeToRefs } from 'pinia'
import { useSnippetStore } from '../stores/snippets'
import SettingsPanel from '../components/SettingsPanel.vue'
import { SNIPPET_LANGUAGES } from '@shared/types'
import type { Snippet, SnippetInput, SnippetLanguage } from '@shared/types'

/**
 * 管理窗 —— 片段的增删改查与筛选
 *
 * 布局：左侧筛选 + 列表，右侧编辑表单。
 * 思路：编辑态基于本地 form 副本，保存时经 IPC 落库并同步 store；
 * 标签按回车或失焦追加，避免误触。
 */

const store = useSnippetStore()
const { snippets } = storeToRefs(store)

// —— 设置面板 ——
const showSettings = ref(false)

// —— 筛选状态 ——
const filterText = ref('')
const filterLang = ref<SnippetLanguage | 'all'>('all')
const filterTag = ref<string>('all')

// —— 编辑状态 ——
const editingId = ref<string | null>(null)
const form = ref<SnippetInput>(emptyForm())
const tagInput = ref('')
const saving = ref(false)
const savedMsg = ref<string | null>(null)
let savedTimer: ReturnType<typeof setTimeout> | null = null
const errMsg = ref<string | null>(null)
let errTimer: ReturnType<typeof setTimeout> | null = null
let offChanged: (() => void) | null = null

// —— 删除撤销窗口 ——
const undoItem = ref<Snippet | null>(null)
let undoTimer: ReturnType<typeof setTimeout> | null = null

/** 生成空白表单 */
function emptyForm(): SnippetInput {
  return {
    title: '',
    language: 'javascript',
    tags: [],
    description: '',
    content: ''
  }
}

/** 全部标签集合（用于标签筛选下拉） */
const allTags = computed(() =>
  Array.from(new Set(snippets.value.flatMap((s) => s.tags))).sort()
)

/** 过滤后的列表：按语言、标签、关键字三重过滤 */
const filtered = computed(() => {
  const q = filterText.value.trim().toLowerCase()
  return snippets.value.filter((s) => {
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
})

/** 是否处于编辑已有片段状态（决定按钮文案与删除可用性） */
const isEditing = computed(() => editingId.value !== null)

/** 开始新建：重置表单 */
function startNew(): void {
  editingId.value = null
  form.value = emptyForm()
  tagInput.value = ''
}

/** 开始编辑某个片段：装入表单副本 */
function startEdit(s: Snippet): void {
  editingId.value = s.id
  form.value = {
    title: s.title,
    language: s.language,
    tags: [...s.tags],
    description: s.description ?? '',
    content: s.content
  }
  tagInput.value = ''
}

/** 添加标签（回车或失焦触发） */
function addTag(): void {
  const t = tagInput.value.trim()
  if (t && !form.value.tags.includes(t)) form.value.tags.push(t)
  tagInput.value = ''
}

/** 移除标签 */
function removeTag(t: string): void {
  form.value.tags = form.value.tags.filter((x) => x !== t)
}

/** 短暂显示保存成功提示，1.5s 后自动消失 */
function flashSaved(msg: string): void {
  if (savedTimer) clearTimeout(savedTimer)
  savedMsg.value = msg
  savedTimer = setTimeout(() => {
    savedMsg.value = null
  }, 1500)
}

/**
 * 短暂显示失败提示，3s 后自动消失。
 * 思路：IPC 失败会被 Electron 包一层 "Error invoking remote method '...':"，
 * 这里剥掉前缀，只留主进程写的中文业务消息，用户才能看懂到底哪里不合法。
 */
function flashError(err: unknown): void {
  const raw = err instanceof Error ? err.message : String(err)
  errMsg.value = raw.replace(
    /^Error invoking remote method '[^']+': (?:\w*Error: )?/,
    ''
  )
  if (errTimer) clearTimeout(errTimer)
  errTimer = setTimeout(() => {
    errMsg.value = null
  }, 3000)
}

/** 导入片段：弹出文件对话框，按 id 去重合并 */
async function importAll(): Promise<void> {
  try {
    const result = await window.api.snippet.importAll()
    if (!result.imported && !result.skipped) return // 用户取消
    // 广播会触发 snippets:changed，但本窗口是发起方不会收到，这里主动刷新
    await store.load()
    flashSaved(
      `导入 ${result.imported} 条${result.skipped ? `，跳过 ${result.skipped} 条重复` : ''}`
    )
  } catch (err) {
    flashError(err)
  }
}

/** 导出全部片段到 JSON 文件 */
async function exportAll(): Promise<void> {
  try {
    const result = await window.api.snippet.exportAll()
    if (result.canceled) return
    flashSaved(`已导出到 ${result.path}`)
  } catch (err) {
    flashError(err)
  }
}

/** 保存：新建或更新，落库后同步 store */
async function save(): Promise<void> {
  if (!form.value.title.trim() || saving.value) return
  saving.value = true
  try {
    // 注意：form 是 ref，form.value 被 Vue 深度代理为 reactive。
    // tags 是 reactive 数组 Proxy，直接传给 IPC 会因无法 structured clone 而报错
    // "An object could not be cloned."。这里用展开运算符解包成普通数组。
    const payload: SnippetInput = {
      title: form.value.title.trim(),
      language: form.value.language,
      tags: [...form.value.tags],
      description: form.value.description?.trim() || undefined,
      content: form.value.content
    }
    if (editingId.value) {
      await store.update(editingId.value, payload)
      flashSaved('已保存')
    } else {
      const created = await store.create(payload)
      editingId.value = created.id
      flashSaved('已创建')
    }
  } catch (err) {
    // 保存失败不能静默：主进程侧拒绝（如超长、语言非法、落盘失败）要看得见
    flashError(err)
  } finally {
    // 无论成败都必须复位，否则按钮永久禁用、用户无法重试
    saving.value = false
  }
}

/** 删除当前编辑的片段（删除后给出 5 秒撤销窗口） */
async function remove(): Promise<void> {
  if (!editingId.value) return
  if (!confirm('确认删除该片段？（5 秒内可撤销）')) return
  // 删除后本地列表就查不到这条了，而撤销需要完整对象，故先取出快照
  const target = snippets.value.find((s) => s.id === editingId.value)
  // catch 分支必然 return，故此处只声明类型，由 try 内赋值完成确定赋值
  let removed: boolean
  try {
    removed = await store.remove(editingId.value)
  } catch (err) {
    // 删除失败时保留当前编辑态，不能跳到空白表单让用户以为已经删掉了
    flashError(err)
    return
  }
  // 主进程报告「本来就不存在」也算删成功（列表已同步过滤），但要说清楚原因
  if (!removed) flashError('该片段已不存在（可能已在其他窗口被删除）')
  if (target) {
    undoItem.value = target
    if (undoTimer) clearTimeout(undoTimer)
    undoTimer = setTimeout(() => {
      undoItem.value = null
      undoTimer = null
    }, 5000)
  }
  startNew()
}

/** 撤销删除：按原 id 把片段加回主进程与本地列表 */
async function undoDelete(): Promise<void> {
  const item = undoItem.value
  if (!item) return
  if (undoTimer) {
    clearTimeout(undoTimer)
    undoTimer = null
  }
  undoItem.value = null
  try {
    await store.restore(item)
    flashSaved('已撤销删除')
  } catch (err) {
    flashError(err)
  }
}

/**
 * 代码编辑区 Tab 缩进：插入两个空格并保持光标位置。
 * 思路：拦截 Tab 默认的焦点切换行为，改为在光标处插入缩进。
 */
function onContentKeydown(e: KeyboardEvent): void {
  if (e.key === 'Tab') {
    e.preventDefault()
    const el = e.target as HTMLTextAreaElement
    const start = el.selectionStart
    const end = el.selectionEnd
    form.value.content =
      form.value.content.slice(0, start) +
      '  ' +
      form.value.content.slice(end)
    nextTick(() => {
      el.selectionStart = el.selectionEnd = start + 2
    })
  }
}

onMounted(() => {
  store.load()
  // 监听数据变更（其他窗口增删改后广播），保持列表同步
  offChanged = window.api.on('snippets:changed', () => store.load())
})

onBeforeUnmount(() => {
  offChanged?.()
  if (savedTimer) clearTimeout(savedTimer)
  if (errTimer) clearTimeout(errTimer)
  if (undoTimer) clearTimeout(undoTimer)
})
</script>

<template>
  <div class="manager">
    <header class="manager__header">
      <h1>Snippet Manager</h1>
      <div class="manager__header-actions">
        <span class="manager__count">共 {{ snippets.length }} 条</span>
        <button class="btn" @click="showSettings = true">设置</button>
        <button class="btn" @click="importAll">导入</button>
        <button class="btn" @click="exportAll">导出</button>
        <button class="btn btn--primary" @click="startNew">+ 新建</button>
      </div>
    </header>

    <div class="manager__body">
      <!-- 左侧：筛选 + 列表 -->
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
            :class="{ 'is-active': s.id === editingId }"
            @click="startEdit(s)"
          >
            <div class="manager__item-title">{{ s.title }}</div>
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

      <!-- 右侧：编辑器 -->
      <section class="manager__editor">
        <div class="field">
          <label>标题</label>
          <input
            v-model="form.title"
            placeholder="片段标题"
            spellcheck="false"
          />
        </div>

        <div class="field-row">
          <div class="field">
            <label>语言</label>
            <select v-model="form.language">
              <option v-for="l in SNIPPET_LANGUAGES" :key="l" :value="l">{{ l }}</option>
            </select>
          </div>
          <div class="field field--tags">
            <label>标签</label>
            <div class="tags">
              <span
                v-for="t in form.tags"
                :key="t"
                class="tag tag--removable"
              >
                {{ t }}
                <button @click="removeTag(t)">×</button>
              </span>
              <input
                v-model="tagInput"
                placeholder="加标签后回车"
                spellcheck="false"
                @keydown.enter.prevent="addTag"
                @blur="addTag"
              />
            </div>
          </div>
        </div>

        <div class="field">
          <label>说明（可选）</label>
          <input
            v-model="form.description"
            placeholder="一句话描述"
            spellcheck="false"
          />
        </div>

        <div class="field field--grow">
          <label>代码</label>
          <textarea
            v-model="form.content"
            class="code-area"
            spellcheck="false"
            placeholder="粘贴代码片段…"
            @keydown="onContentKeydown"
          ></textarea>
        </div>

        <div class="actions">
          <button
            class="btn btn--primary"
            :disabled="!form.title.trim() || saving"
            @click="save"
          >
            {{ isEditing ? '保存修改' : '创建片段' }}
          </button>
          <button v-if="isEditing" class="btn btn--danger" :disabled="saving" @click="remove">
            删除
          </button>
          <button class="btn" @click="startNew">清空</button>
          <span v-if="savedMsg" class="saved-toast">{{ savedMsg }}</span>
          <span v-if="undoItem" class="undo-toast">
            已删除「{{ undoItem.title }}」
            <button class="undo-btn" @click="undoDelete">撤销</button>
          </span>
          <span v-if="errMsg" class="saved-toast saved-toast--error">{{ errMsg }}</span>
        </div>
      </section>
    </div>

    <SettingsPanel v-if="showSettings" @close="showSettings = false" />
  </div>
</template>

<style scoped>
.manager {
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--bg);
}

.manager__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  border-bottom: 1px solid var(--border);
}
.manager__header h1 {
  font-size: 16px;
  font-weight: 600;
}
.manager__header-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}
.manager__count {
  font-size: 12px;
  color: var(--text-faint);
}

.manager__body {
  flex: 1;
  display: flex;
  min-height: 0;
}

/* 左侧 */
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

/* 右侧编辑器 */
.manager__editor {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 16px 18px;
  gap: 12px;
  min-width: 0;
  overflow-y: auto;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.field--grow {
  flex: 1;
  min-height: 160px;
}
.field label {
  font-size: 12px;
  color: var(--text-dim);
}
.field input,
.field select {
  padding: 8px 10px;
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  border-radius: 6px;
}
.field-row {
  display: flex;
  gap: 12px;
}
.field-row .field {
  flex: 1;
}

.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  padding: 6px 8px;
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  border-radius: 6px;
  min-height: 36px;
}
.tags input {
  flex: 1;
  min-width: 80px;
  padding: 2px 0;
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
.tag--removable {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.tag--removable button {
  font-size: 13px;
  line-height: 1;
  color: var(--text-dim);
  padding: 0;
}
.tag--removable button:hover {
  color: var(--danger);
}

.code-area {
  flex: 1;
  padding: 12px 14px;
  background: #f6f8fa;
  border: 1px solid var(--border);
  border-radius: 8px;
  font-family: var(--mono);
  font-size: 12.5px;
  line-height: 1.6;
  resize: none;
  white-space: pre;
  overflow: auto;
}

.actions {
  display: flex;
  gap: 10px;
  padding-top: 4px;
  align-items: center;
}
.saved-toast {
  margin-left: auto;
  color: var(--accent);
  font-size: 13px;
  background: var(--accent-soft);
  padding: 4px 12px;
  border-radius: 6px;
}
.btn {
  padding: 8px 16px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--bg-elevated);
  font-size: 13px;
}
.btn:hover:not(:disabled) {
  background: var(--bg-hover);
}
.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.btn--primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}
.btn--primary:hover:not(:disabled) {
  filter: brightness(1.08);
  background: var(--accent);
}
.btn--danger {
  color: var(--danger);
  border-color: var(--danger);
}
.btn--danger:hover {
  background: rgba(220, 38, 38, 0.08);
}
.saved-toast--error {
  color: var(--danger);
  background: transparent;
}
.undo-toast {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-left: 8px;
  font-size: 12px;
  color: var(--text-dim);
}
.undo-btn {
  border: none;
  background: transparent;
  color: var(--accent);
  cursor: pointer;
  font-size: 12px;
  padding: 0;
}
.undo-btn:hover {
  text-decoration: underline;
}
</style>
