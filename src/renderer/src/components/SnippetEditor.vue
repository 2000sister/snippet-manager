<script setup lang="ts">
import { ref, computed, nextTick, watch } from 'vue'
import { SNIPPET_LANGUAGES } from '@shared/types'
import type { Snippet, SnippetInput } from '@shared/types'

/**
 * 片段编辑器 —— 右侧表单区
 *
 * 思路：编辑器不持有「在编辑谁」的身份，只渲染父级给的初始值副本，
 * 并把用户意图（submit / remove / clear / undo）向上抛，落库与撤销窗口统一由 Manager 负责，
 * 避免两侧各存一份状态导致漂移。
 * 表单装填走 props.initial：父级每次新建 / 编辑都换一个新引用，watch 命中即重新装载。
 * 标签按回车或失焦追加，避免误触。
 */

const props = defineProps<{
  /** null 表示新建态 */
  editingId: string | null
  /** 父级构造的初始表单值：startNew / startEdit 时替换引用即可触发装载 */
  initial: SnippetInput
  saving: boolean
  /** 提示条：成功/失败共用，由父级产生 */
  toast: { text: string; error: boolean } | null
  /** 撤销窗口内的被删片段 */
  undoTarget: Snippet | null
}>()

const emit = defineEmits<{
  submit: [payload: SnippetInput]
  remove: []
  clear: []
  undo: []
}>()

/** 深拷贝一份表单：tags 必须换新数组，否则会和父级的 form 共享同一个 Proxy 数组 */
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

// —— 表单副本：父级改 initial 时整体换引用，编辑器内部不再被父级直接改写 ——
const form = ref<SnippetInput>(cloneForm(props.initial))
const tagInput = ref('')

/**
 * 装载钩子：父级每次 startNew / startEdit 都会换一个新对象引用，这里整表重装。
 * 顺带复位标签输入框 —— 该状态归编辑器内部所有，父级的 startNew / startEdit 已经看不到它，
 * 若不在装载时清掉，「打了一半标签再点清空 / 切换片段」会残留旧文字（与原实现不一致）。
 */
watch(
  () => props.initial,
  (v) => {
    form.value = cloneForm(v)
    tagInput.value = ''
  }
)

/** 是否处于编辑已有片段状态（决定按钮文案与删除可用性） */
const isEditing = computed(() => props.editingId !== null)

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
      form.value.content.slice(0, start) + '  ' + form.value.content.slice(end)
    nextTick(() => {
      el.selectionStart = el.selectionEnd = start + 2
    })
  }
}

/**
 * 提交：标题为空或正在保存时直接返回（按钮虽已禁用，回车 / 代码路径仍可能触发）。
 * 注意：tags 必须展开成普通数组 —— form.value 被 Vue 深度代理成 reactive，
 * 其数组是 Proxy，直接传给 IPC 会因无法 structured clone 而报
 * "An object could not be cloned."。
 */
function emitSubmit(): void {
  if (!form.value.title.trim() || props.saving) return
  emit('submit', { ...form.value, tags: [...form.value.tags] })
}
</script>

<template>
  <section class="manager__editor">
    <div class="field">
      <label>标题</label>
      <input v-model="form.title" placeholder="片段标题" spellcheck="false" />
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
          <span v-for="t in form.tags" :key="t" class="tag tag--removable">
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

    <div class="field field--inline">
      <label>
        <input v-model="form.pinned" type="checkbox" />
        置顶（排序时优先显示）
      </label>
    </div>

    <div class="field">
      <label>说明（可选）</label>
      <input v-model="form.description" placeholder="一句话描述" spellcheck="false" />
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
        @click="emitSubmit"
      >
        {{ isEditing ? '保存修改' : '创建片段' }}
      </button>
      <button
        v-if="isEditing"
        class="btn btn--danger"
        :disabled="saving"
        @click="emit('remove')"
      >
        删除
      </button>
      <button class="btn" @click="emit('clear')">清空</button>
      <span
        v-if="props.toast"
        class="saved-toast"
        :class="{ 'saved-toast--error': props.toast.error }"
        >{{ props.toast.text }}</span
      >
      <span v-if="props.undoTarget" class="undo-toast">
        已删除「{{ props.undoTarget.title }}」
        <button class="undo-btn" @click="emit('undo')">撤销</button>
      </span>
    </div>
  </section>
</template>

<style scoped>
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
/* 置顶复选框行：与列式 .field 区分，让勾选框与文案水平对齐 */
.field--inline {
  display: flex;
  align-items: center;
}
.field--inline label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}
/* 上方的 .field input 规则是为文本框写的，复选框必须撤销掉那套内边距/边框，否则会变成大方块 */
.field--inline input[type='checkbox'] {
  padding: 0;
  border: none;
  border-radius: 0;
  background: transparent;
  width: auto;
  flex-shrink: 0;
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

/* SnippetList 里另有一份列表标签用的 .tag；编辑器这份作用于「可删除标签」(.tag--removable)，
   scoped 样式作用域独立，两份互不污染，故此处保留。 */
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
