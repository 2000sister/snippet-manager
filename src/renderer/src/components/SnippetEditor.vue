<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { Snippet, SnippetInput } from '@shared/types'
import { LANGUAGE_OPTIONS } from '../utils/languages'
import { highlightCode } from '../utils/highlight'

/**
 * 片段编辑器 —— 右侧图样表单区
 *
 * 思路：编辑器不持有「在编辑谁」的身份，只渲染父级给的初始值副本，
 * 并把用户意图（submit / remove / clear / undo / dirty-change）向上抛，
 * 落库与撤销窗口统一由 Manager 负责，避免两侧各存一份状态导致漂移。
 * 表单装填走 props.initial：父级每次新建 / 编辑 / 保存成功都换一个新引用，watch 命中即重新装载。
 * 标签按回车或失焦追加，避免误触。
 */
const props = defineProps<{
  /** null 表示新建态 */
  editingId: string | null
  /** 父级构造的初始表单值：startNew / startEdit / 保存成功后替换引用即可触发装载 */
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
  'dirty-change': [dirty: boolean]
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
const hlRef = ref<HTMLPreElement | null>(null)

/**
 * 装载钩子：父级每次 startNew / startEdit 都会换一个新对象引用，这里整表重装。
 * 顺带复位标签输入框 —— 该状态归编辑器内部所有，若不在装载时清掉，
 * 「打了一半标签再点清空 / 切换片段」会残留旧文字。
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

/** 用来判断「是否有未保存修改」的规范化签名 */
function signature(f: SnippetInput): string {
  return JSON.stringify([
    f.title,
    f.language,
    [...f.tags],
    f.description ?? '',
    f.content,
    f.pinned ?? false
  ])
}

/** 是否有未保存修改：与装载时的 initial 逐字段比对 */
const isDirty = computed(
  () => signature(form.value) !== signature(cloneForm(props.initial))
)

watch(isDirty, (v) => emit('dirty-change', v), { immediate: true })

/** 与预览同口径的高亮 HTML（末尾补换行，保证高度与 textarea 一致） */
const highlighted = computed(() => highlightCode(form.value.content, form.value.language) + '\n')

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
 * 代码编辑区 Tab 缩进：无修饰键的 Tab 插入两个空格并保持光标位置。
 * Shift+Tab 与带修饰键的 Tab 不拦截，让键盘用户能离开代码区（不构成键盘陷阱）。
 */
function onContentKeydown(e: KeyboardEvent): void {
  if (
    e.key === 'Tab' &&
    !e.shiftKey &&
    !e.ctrlKey &&
    !e.altKey &&
    !e.metaKey
  ) {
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

/** 让叠层高亮跟随 textarea 滚动 */
function onCodeScroll(e: Event): void {
  const textarea = e.target as HTMLTextAreaElement
  if (!hlRef.value) return
  hlRef.value.scrollTop = textarea.scrollTop
  hlRef.value.scrollLeft = textarea.scrollLeft
}

/**
 * 提交：标题为空或正在保存时直接返回（按钮虽已禁用，回车 / Ctrl+S 仍可能触发）。
 * 注意：tags 必须展开成普通数组 —— form.value 被 Vue 深度代理成 reactive，
 * 其数组是 Proxy，直接传给 IPC 会因无法 structured clone 而报
 * "An object could not be cloned."。
 */
function emitSubmit(): void {
  if (!form.value.title.trim() || props.saving) return
  emit('submit', { ...form.value, tags: [...form.value.tags] })
}

defineExpose({ submit: emitSubmit })
</script>

<template>
  <section class="manager__editor" aria-label="片段编辑">
    <div class="editor__inner">
      <div class="editor__head">
        <div class="editor__mode">
          <span class="editor__kicker">{{ isEditing ? '编辑片段' : '新建片段' }}</span>
          <span v-if="isDirty" class="editor__dirty" role="status"
            ><i class="editor__dirty-mark" aria-hidden="true"></i>未保存</span
          >
        </div>
        <span class="editor__shortcut-hint">Ctrl+S 保存</span>
      </div>

      <div class="field">
        <label for="snippet-title">标题</label>
        <input
          id="snippet-title"
          v-model="form.title"
          type="text"
          placeholder="片段标题"
          spellcheck="false"
          autocomplete="off"
        />
      </div>

      <div class="field-row">
        <div class="field field--lang">
          <label for="snippet-language">语言</label>
          <select id="snippet-language" v-model="form.language">
            <option v-for="l in LANGUAGE_OPTIONS" :key="l.value" :value="l.value">
              {{ l.label }}
            </option>
          </select>
        </div>
        <div class="field field--tags">
          <label for="snippet-tags">标签</label>
          <div class="tags">
            <span v-for="t in form.tags" :key="t" class="token token--tag tag-removable">
              {{ t }}
              <button
                type="button"
                class="tag-remove"
                :aria-label="`移除标签 ${t}`"
                @click="removeTag(t)"
              >
                <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
                  <path
                    d="M2.5 2.5l7 7m0-7l-7 7"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.5"
                    stroke-linecap="round"
                  />
                </svg>
              </button>
            </span>
            <input
              id="snippet-tags"
              v-model="tagInput"
              type="text"
              placeholder="加标签后回车"
              spellcheck="false"
              autocomplete="off"
              @keydown.enter.prevent="addTag"
              @blur="addTag"
            />
          </div>
        </div>
      </div>

      <div class="field field--inline">
        <label for="snippet-pinned" class="check-label">
          <input id="snippet-pinned" v-model="form.pinned" type="checkbox" class="checkbox" />
          <span>置顶（排序时优先显示）</span>
        </label>
      </div>

      <div class="field">
        <label for="snippet-description">说明（可选）</label>
        <input
          id="snippet-description"
          v-model="form.description"
          type="text"
          placeholder="一句话描述"
          spellcheck="false"
          autocomplete="off"
        />
      </div>

      <div class="field field--grow">
        <label for="snippet-content">代码</label>
        <div class="code-editor">
          <pre ref="hlRef" class="code-editor__hl" aria-hidden="true"><code :class="`language-${form.language}`" v-html="highlighted"></code></pre>
          <textarea
            id="snippet-content"
            v-model="form.content"
            class="code-area"
            spellcheck="false"
            placeholder="粘贴代码片段…"
            @keydown="onContentKeydown"
            @scroll="onCodeScroll"
          ></textarea>
        </div>
      </div>

      <div class="actions-dock">
        <p
          v-if="props.toast"
          class="editor-toast"
          :class="props.toast.error ? 'editor-toast--error' : 'editor-toast--ok'"
          :role="props.toast.error ? 'alert' : 'status'"
        >
          <span class="editor-toast__icon" aria-hidden="true">
            <svg v-if="props.toast.error" viewBox="0 0 16 16" width="14" height="14">
              <path
                d="M8 2.2l6 10.6H2L8 2.2z"
                fill="none"
                stroke="currentColor"
                stroke-width="1.4"
                stroke-linejoin="round"
              />
              <path d="M8 6.3v3.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
              <circle cx="8" cy="11.3" r="0.8" fill="currentColor" />
            </svg>
            <svg v-else viewBox="0 0 16 16" width="14" height="14">
              <path
                d="M3 8.5l3.2 3.2L13 4.8"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </span>
          <span class="editor-toast__text">{{ props.toast.text }}</span>
        </p>
        <div v-if="props.undoTarget" class="undo-bar" role="status">
          <span class="undo-bar__text">已删除「{{ props.undoTarget.title }}」</span>
          <button type="button" class="btn btn--sm" @click="emit('undo')">撤销</button>
        </div>
        <div class="actions">
          <button
            type="button"
            class="btn btn--primary"
            :disabled="!form.title.trim() || saving"
            @click="emitSubmit"
          >
            {{ isEditing ? '保存修改' : '创建片段' }}
          </button>
          <button
            v-if="isEditing"
            type="button"
            class="btn btn--danger"
            :disabled="saving"
            @click="emit('remove')"
          >
            删除
          </button>
          <button
            type="button"
            class="btn btn--ghost"
            :disabled="!isDirty"
            @click="emit('clear')"
          >
            {{ isEditing ? '放弃修改' : '清空' }}
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.manager__editor {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  background: var(--sheet);
}
.editor__inner {
  max-width: 720px;
  min-height: 100%;
  margin: 0 auto;
  padding: 16px 20px 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.editor__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.editor__mode {
  display: flex;
  align-items: center;
  gap: 10px;
}
.editor__kicker {
  font-family: var(--mono);
  font-size: 12px;
  letter-spacing: 0.08em;
  color: var(--ink-3);
}
.editor__dirty {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  font-weight: 500;
  color: var(--ink-2);
}
.editor__dirty-mark {
  display: inline-block;
  width: 6px;
  height: 6px;
  background: var(--ink-2);
  flex: none;
}
.editor__shortcut-hint {
  font-family: var(--mono);
  font-size: 12px;
  color: var(--ink-3);
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.field > label {
  font-size: 12px;
  letter-spacing: 0.04em;
  color: var(--ink-3);
}
.field input[type='text'],
.field select {
  width: 100%;
  padding: 8px 10px;
  font-size: 13px;
  color: var(--ink);
  background: var(--sheet);
  border: 1px solid var(--rule);
  border-radius: var(--radius);
  transition:
    border-color 120ms ease,
    box-shadow 120ms ease;
}
.field input[type='text']:focus,
.field select:focus {
  border-color: var(--blue);
  box-shadow: 0 0 0 2px var(--blue-ring);
  outline: none;
}
#snippet-title {
  font-size: 14px;
  font-weight: 500;
}
.field--grow {
  flex: 1;
  min-height: 240px;
}
.field--inline {
  display: flex;
  align-items: flex-start;
}
.check-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--ink-2);
  cursor: pointer;
}
.checkbox {
  width: 15px;
  height: 15px;
  accent-color: var(--ink);
  cursor: pointer;
  flex: none;
}
.field-row {
  display: flex;
  gap: 12px;
  align-items: flex-start;
}
.field-row .field--lang {
  flex: 0 0 168px;
}
.field-row .field--tags {
  flex: 1;
}

.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  min-height: 36px;
  padding: 5px 8px;
  background: var(--sheet);
  border: 1px solid var(--rule);
  border-radius: var(--radius);
  transition:
    border-color 120ms ease,
    box-shadow 120ms ease;
}
.tags:focus-within {
  border-color: var(--blue);
  box-shadow: 0 0 0 2px var(--blue-ring);
}
.tags input {
  flex: 1;
  min-width: 96px;
  padding: 2px 0;
  font-size: 13px;
}
.tags input:focus-visible {
  outline: none;
}
.tag-removable {
  gap: 4px;
  padding-right: 3px;
}
.tag-remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  color: var(--ink-3);
}
.tag-remove:hover {
  color: var(--danger);
}

.code-editor {
  position: relative;
  flex: 1;
  min-height: 240px;
  border: 1px solid var(--rule);
  border-radius: var(--radius);
  background: var(--sheet-recess);
  overflow: hidden;
  transition:
    border-color 120ms ease,
    box-shadow 120ms ease;
}
.code-editor:focus-within {
  border-color: var(--blue);
  box-shadow: 0 0 0 2px var(--blue-ring);
}
.code-editor__hl,
.code-area {
  position: absolute;
  inset: 0;
  margin: 0;
  padding: 12px 14px;
  font-family: var(--mono);
  font-size: 13px;
  line-height: 1.65;
  tab-size: 2;
  white-space: pre;
  word-wrap: normal;
  overflow: auto;
}
.code-editor__hl {
  overflow: hidden;
  pointer-events: none;
  color: var(--ink);
  background: transparent;
}
.code-editor__hl code {
  font-family: inherit;
  background: transparent;
  padding: 0;
}
.code-area {
  width: 100%;
  height: 100%;
  border: none;
  outline: none;
  resize: none;
  background: transparent;
  color: transparent;
  caret-color: var(--ink);
}
.code-area:focus {
  outline: none;
  box-shadow: none;
}
.code-area::placeholder {
  color: var(--ink-3);
}

.actions-dock {
  position: sticky;
  bottom: 0;
  margin-top: auto;
  padding: 10px 0 12px;
  border-top: 1px solid var(--rule);
  background: var(--sheet);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.editor-toast {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border-radius: var(--radius);
  font-size: 13px;
  line-height: 1.45;
  animation: fade-in 150ms ease-out both;
}
.editor-toast--ok {
  background: var(--ok-soft);
  color: var(--ok);
  border: 1px solid rgba(28, 107, 69, 0.28);
}
.editor-toast--error {
  background: var(--danger-soft);
  color: var(--danger);
  border: 1px solid rgba(179, 38, 30, 0.3);
}
.editor-toast__icon {
  flex: none;
  display: inline-flex;
  margin-top: 2px;
}
.editor-toast__text {
  word-break: break-word;
}
.undo-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 6px 8px 6px 10px;
  border: 1px dashed var(--rule);
  border-radius: var(--radius);
  background: var(--sheet-recess);
  font-size: 13px;
  color: var(--ink-2);
  animation: fade-in 150ms ease-out both;
}
.undo-bar__text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.actions {
  display: flex;
  gap: 8px;
  align-items: center;
}
</style>
