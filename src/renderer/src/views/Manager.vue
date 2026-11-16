<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { storeToRefs } from 'pinia'
import { useSnippetStore } from '../stores/snippets'
import SettingsPanel from '../components/SettingsPanel.vue'
import SnippetList from '../components/SnippetList.vue'
import SnippetEditor from '../components/SnippetEditor.vue'
import type { Snippet, SnippetInput } from '@shared/types'

/**
 * 管理窗 —— 片段的增删改查
 *
 * 布局：左侧筛选 + 列表（SnippetList 负责，点击只抛 select），右侧编辑表单（SnippetEditor 负责）。
 * 思路：本组件只做编排 —— 持有 store、当前编辑 id、给编辑器的初始表单值、提示条与撤销窗口；
 * 表单内部状态（标签输入、Tab 缩进）归编辑器，保存经 IPC 落库并同步 store。
 */

const store = useSnippetStore()
const { snippets } = storeToRefs(store)

// —— 设置面板 ——
const showSettings = ref(false)

// —— 编辑状态 ——
const editingId = ref<string | null>(null)
/** 交给编辑器的初始表单值：新建 / 编辑时整体换引用，编辑器 watch 命中即重新装载 */
const form = ref<SnippetInput>(emptyForm())
const saving = ref(false)
let offChanged: (() => void) | null = null

// —— 提示条（成功 / 失败共用一条，由编辑器渲染） ——
const toast = ref<{ text: string; error: boolean } | null>(null)
let toastTimer: ReturnType<typeof setTimeout> | null = null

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
    content: '',
    pinned: false
  }
}

/** 深拷贝一份表单值，供编辑器装载（tags 换新数组，避免与编辑器内的副本共享同一份 Proxy） */
function cloneForm(src: SnippetInput): SnippetInput {
  return {
    title: src.title,
    language: src.language,
    tags: [...src.tags],
    description: src.description ?? '',
    content: src.content,
    pinned: src.pinned ?? false
  }
}

/** 开始新建：重置表单（编辑器内部状态由其装载钩子复位） */
function startNew(): void {
  editingId.value = null
  form.value = emptyForm()
}

/** 开始编辑某个片段：装入表单副本 */
function startEdit(s: Snippet): void {
  editingId.value = s.id
  form.value = cloneForm(s)
}

/**
 * 短暂显示提示条：成功 1.5s、失败 3s 后自动消失。
 * 思路：成功与失败共用同一个状态位，新提示直接顶掉旧的，避免两条同时挂在按钮行上。
 */
function flash(text: string, error: boolean, ms: number): void {
  if (toastTimer) clearTimeout(toastTimer)
  toast.value = { text, error }
  toastTimer = setTimeout(() => {
    toast.value = null
    toastTimer = null
  }, ms)
}

/** 短暂显示保存成功提示，1.5s 后自动消失 */
function flashSaved(msg: string): void {
  flash(msg, false, 1500)
}

/**
 * 短暂显示失败提示，3s 后自动消失。
 * 思路：IPC 失败会被 Electron 包一层 "Error invoking remote method '...':"，
 * 这里剥掉前缀，只留主进程写的中文业务消息，用户才能看懂到底哪里不合法。
 */
function flashError(err: unknown): void {
  const raw = err instanceof Error ? err.message : String(err)
  flash(
    raw.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/, ''),
    true,
    3000
  )
}

/** 启动诊断：本次读盘若有坏记录被跳过，必须让用户知道（数据可能不完整） */
async function reportStoreDiagnostics(): Promise<void> {
  try {
    const diag = await window.api.snippet.diagnostics()
    if (diag.droppedOnLoad > 0) {
      flashError(
        `启动时跳过 ${diag.droppedOnLoad} 条无法识别的片段记录，原文件已保留备份`
      )
    }
  } catch (err) {
    // 诊断失败不应打扰用户，仅留日志
    console.warn('[manager] 读取启动诊断失败：', err)
  }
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

/** 保存：新建或更新，落库后同步 store（payload 由编辑器 submit 事件给出） */
async function save(payload: SnippetInput): Promise<void> {
  if (saving.value) return
  saving.value = true
  try {
    // 注意：编辑器抛上来的 payload 虽已是普通对象，tags 仍再展开一次作为兜底 ——
    // reactive 数组是 Proxy，直接传给 IPC 会因无法 structured clone 而报
    // "An object could not be cloned."。
    const input: SnippetInput = {
      title: payload.title.trim(),
      language: payload.language,
      tags: [...payload.tags],
      description: payload.description?.trim() || undefined,
      content: payload.content,
      // 置顶走普通 create/update 通道：create 时直接落库为 true，update 时作为白名单字段合并
      pinned: payload.pinned ?? false
    }
    if (editingId.value) {
      await store.update(editingId.value, input)
      flashSaved('已保存')
    } else {
      const created = await store.create(input)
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

onMounted(() => {
  store.load()
  // 读盘被跳过坏记录时，打包态用户看不到 DevTools 日志，必须由 UI 告知
  void reportStoreDiagnostics()
  // 监听数据变更（其他窗口增删改后广播），保持列表同步
  offChanged = window.api.on('snippets:changed', () => store.load())
})

onBeforeUnmount(() => {
  offChanged?.()
  if (toastTimer) clearTimeout(toastTimer)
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
      <SnippetList
        :snippets="snippets"
        :editing-id="editingId"
        @select="startEdit"
      />

      <!-- 右侧：编辑器 -->
      <SnippetEditor
        :editing-id="editingId"
        :initial="form"
        :saving="saving"
        :toast="toast"
        :undo-target="undoItem"
        @submit="save"
        @remove="remove"
        @clear="startNew"
        @undo="undoDelete"
      />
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

/* 左侧样式已迁至 SnippetList.vue，右侧编辑器样式已迁至 SnippetEditor.vue；
   按钮样式已上提至 assets/styles/base.css，此处只剩窗口骨架。 */
</style>
