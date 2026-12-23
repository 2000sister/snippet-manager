<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, nextTick } from 'vue'

/**
 * 设置面板 —— 「唤起快捷键」与「复制后保留搜索窗」
 *
 * 设计思路（F2）：快捷键由用户在面板里重新录制，保存即生效；
 * 保存失败必须把主进程抛回的错误显示在面板内（D3 的用户可见化落点），
 * 不允许静默失败 —— 否则用户以为改了，实际旧键还在生效。
 * 快捷键报错要同时说明「哪个键没绑上」和「当前仍生效的是哪个键」。
 *
 * 面板自带 position: fixed 蒙层，不依赖父级布局，避免污染 Manager 的样式；
 * 键盘：Esc 关闭（录制中则取消录制），Tab 在面板内循环，打开时焦点落在录制框。
 */

const emit = defineEmits<{ close: [] }>()

/** 设置默认快捷键（与主进程 settings.ts 的 DEFAULTS 保持一致） */
const DEFAULT_SHORTCUT = 'Ctrl+Shift+Space'

const currentShortcut = ref('')
const keepOpen = ref(false)
const draft = ref('')
const recording = ref(false)
const saving = ref(false)
const error = ref<string | null>(null)
const flashMsg = ref<string | null>(null)
const recordHint = ref('')
const recorderRef = ref<HTMLInputElement | null>(null)
const panelRef = ref<HTMLDivElement | null>(null)
let flashTimer: ReturnType<typeof setTimeout> | null = null
let previouslyFocused: HTMLElement | null = null

/** 短暂显示成功提示，1.5s 后自动消失 */
function flash(msg: string): void {
  if (flashTimer) clearTimeout(flashTimer)
  flashMsg.value = msg
  flashTimer = setTimeout(() => {
    flashMsg.value = null
  }, 1500)
}

/** 从主进程读取当前生效的设置（快捷键 + 复制后保留窗口） */
async function load(): Promise<void> {
  try {
    const s = await window.api.settings.get()
    currentShortcut.value = s.searchShortcut
    keepOpen.value = s.keepOpenAfterCopy
  } catch (err) {
    error.value = toMessage(err)
  }
}

/** 进入录制态：清空草稿并聚焦输入框 */
async function startRecording(): Promise<void> {
  error.value = null
  draft.value = ''
  recording.value = true
  recordHint.value = '需要 Ctrl/Alt/Shift/Meta + 主键'
  await nextTick()
  recorderRef.value?.focus()
}

/** 取消录制：丢弃草稿并退出录制态（录制中唯一不写盘的出口） */
async function cancelRecording(): Promise<void> {
  recording.value = false
  draft.value = ''
  recordHint.value = ''
  error.value = null
  await nextTick()
  recorderRef.value?.focus()
}

/** 把 e.key 归一成 Electron Accelerator 主键；纯修饰键返回 null */
function mainKeyOf(e: KeyboardEvent): string | null {
  const k = e.key
  if (k === 'Control' || k === 'Shift' || k === 'Alt' || k === 'Meta') return null
  if (k === ' ' || k === 'Spacebar') return 'Space'
  const named: Record<string, string> = {
    Enter: 'Enter',
    Escape: 'Escape',
    Tab: 'Tab',
    Backspace: 'Backspace',
    Delete: 'Delete',
    Home: 'Home',
    End: 'End',
    PageUp: 'PageUp',
    PageDown: 'PageDown',
    ArrowUp: 'Up',
    ArrowDown: 'Down',
    ArrowLeft: 'Left',
    ArrowRight: 'Right'
  }
  if (named[k]) return named[k]
  // F1 - F24 使用原名
  if (/^F\d{1,2}$/.test(k)) return k
  // 单字符（字母 / 数字 / 符号）
  if (k.length === 1) return k.toUpperCase()
  return null
}

/** 拼装 Accelerator：修饰键顺序固定 Ctrl+Alt+Shift+Meta，必须至少一个修饰键 + 一个主键 */
function buildAccelerator(e: KeyboardEvent): string | null {
  const main = mainKeyOf(e)
  if (!main) return null
  const mods: string[] = []
  if (e.ctrlKey) mods.push('Ctrl')
  if (e.altKey) mods.push('Alt')
  if (e.shiftKey) mods.push('Shift')
  if (e.metaKey) mods.push('Meta')
  if (!mods.length) return null
  return [...mods, main].join('+')
}

/** 录制态接管 keydown：阻止默认行为与冒泡，避免触发页面其它快捷键 */
function onRecorderKeydown(e: KeyboardEvent): void {
  if (!recording.value) return
  // 不带修饰键的 Tab 留给焦点切换，避免录制态变成键盘陷阱；Ctrl+Tab 之类仍可录为主键
  if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) return
  e.preventDefault()
  e.stopPropagation()
  if (e.key === 'Escape') {
    void cancelRecording()
    return
  }
  const accel = buildAccelerator(e)
  if (!accel) {
    draft.value = ''
    recordHint.value = '需要 Ctrl/Alt/Shift/Meta + 主键'
    return
  }
  draft.value = accel
  recordHint.value = `候选：${accel}`
}

/** 去掉 IPC 错误前缀，只留主进程抛出的业务消息 */
function toMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err)
  return raw.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/, '')
}

/** 保存快捷键：主进程「先绑后写」，绑不上会抛错，此处必须展示出来 */
async function save(accelerator: string): Promise<void> {
  if (saving.value || !accelerator) return
  saving.value = true
  error.value = null
  try {
    const next = await window.api.settings.update({
      searchShortcut: accelerator
    })
    currentShortcut.value = next.searchShortcut
    draft.value = ''
    recording.value = false
    flash('已保存')
  } catch (err) {
    // 保存失败：磁盘与生效绑定都还是旧值，面板展示值保持旧值不变；
    // 报错里同时点明「当前仍生效的是哪个键」，避免用户误以为旧键也失效了
    const msg = toMessage(err)
    error.value = currentShortcut.value
      ? `${msg}；当前仍为 ${currentShortcut.value}`
      : msg
  } finally {
    saving.value = false
  }
}

/** 切换「复制后保留搜索窗」：勾选即保存，失败回滚复选框并显示原因 */
async function toggleKeepOpen(e: Event): Promise<void> {
  const next = (e.target as HTMLInputElement).checked
  const prev = keepOpen.value
  keepOpen.value = next
  saving.value = true
  error.value = null
  try {
    const s = await window.api.settings.update({ keepOpenAfterCopy: next })
    keepOpen.value = s.keepOpenAfterCopy
    flash('已保存')
  } catch (err) {
    // 保存失败必须回滚，否则界面显示与磁盘不一致
    keepOpen.value = prev
    error.value = toMessage(err)
  } finally {
    saving.value = false
  }
}

/** 可聚焦元素列表（用于 Tab 陷阱） */
function focusableItems(): HTMLElement[] {
  const panel = panelRef.value
  if (!panel) return []
  return Array.from(
    panel.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
    )
  ).filter((el) => el.offsetParent !== null)
}

/** 窗口级按键：Esc 关闭 / 取消录制；Tab 在弹窗内循环 */
function onWindowKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    if (recording.value) void cancelRecording()
    else emit('close')
    return
  }
  if (e.key === 'Tab') {
    const items = focusableItems()
    if (!items.length) return
    const first = items[0]
    const last = items[items.length - 1]
    const active = document.activeElement as HTMLElement | null
    const inside = !!active && !!panelRef.value?.contains(active)
    if (e.shiftKey) {
      if (!inside || active === first) {
        e.preventDefault()
        last.focus()
      }
    } else if (!inside || active === last) {
      e.preventDefault()
      first.focus()
    }
  }
}

onMounted(() => {
  previouslyFocused = document.activeElement as HTMLElement | null
  window.addEventListener('keydown', onWindowKeydown)
  void load()
  void nextTick(() => recorderRef.value?.focus())
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onWindowKeydown)
  if (flashTimer) clearTimeout(flashTimer)
  previouslyFocused?.focus?.()
})
</script>

<template>
  <div class="settings-mask" @click.self="emit('close')">
    <div
      ref="panelRef"
      class="settings-panel"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <header class="settings-panel__header">
        <h2 id="settings-title">设置</h2>
        <button
          type="button"
          class="settings-panel__close"
          aria-label="关闭设置"
          title="关闭（Esc）"
          @click="emit('close')"
        >
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path
              d="M3.5 3.5l9 9m0-9l-9 9"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linecap="round"
            />
          </svg>
        </button>
      </header>

      <section class="settings-group" aria-labelledby="settings-shortcut-label">
        <h3 id="settings-shortcut-label" class="settings-group__title">唤起快捷键</h3>
        <label for="shortcut-recorder" class="settings-field__label">全局快捷键</label>
        <div class="settings-panel__row">
          <input
            id="shortcut-recorder"
            ref="recorderRef"
            class="settings-panel__input"
            :class="{ 'is-recording': recording }"
            :value="recording ? draft : currentShortcut"
            :placeholder="recording ? '按下 Ctrl/Alt/Shift + 主键…' : '未设置'"
            readonly
            spellcheck="false"
            @keydown="onRecorderKeydown"
          />
          <button
            v-if="!recording"
            type="button"
            class="btn"
            :disabled="saving"
            @click="startRecording"
          >
            重新录制
          </button>
          <button v-else type="button" class="btn" :disabled="saving" @click="cancelRecording">
            取消
          </button>
        </div>
        <p class="settings-panel__hint">
          {{
            recording
              ? recordHint || '按 Ctrl/Alt/Shift + 主键，Esc 取消'
              : '按当前快捷键可从任意窗口唤起搜索窗。'
          }}
        </p>
        <p v-if="error" class="settings-panel__error" role="alert">{{ error }}</p>
        <div class="settings-panel__actions">
          <button
            type="button"
            class="btn btn--primary"
            :disabled="!draft || saving"
            @click="save(draft)"
          >
            保存
          </button>
          <button
            type="button"
            class="btn"
            :disabled="saving || recording"
            @click="save(DEFAULT_SHORTCUT)"
          >
            恢复默认
          </button>
          <span v-if="flashMsg" class="settings-panel__flash" role="status">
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
            {{ flashMsg }}
          </span>
        </div>
      </section>

      <hr class="settings-panel__rule" />

      <section class="settings-group" aria-labelledby="settings-copy-label">
        <h3 id="settings-copy-label" class="settings-group__title">复制行为</h3>
        <label class="settings-panel__toggle">
          <input
            type="checkbox"
            class="checkbox"
            :checked="keepOpen"
            :disabled="saving"
            @change="toggleKeepOpen"
          />
          <span>复制片段后保留搜索窗</span>
        </label>
        <p class="settings-panel__hint">
          开启后，在搜索面板回车复制不会关闭窗口，便于连续取用多个片段。
        </p>
      </section>

      <footer class="settings-panel__foot">Esc 关闭</footer>
    </div>
  </div>
</template>

<style scoped>
.settings-mask {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(22, 24, 28, 0.28);
  animation: fade-in 150ms ease-out both;
}
.settings-panel {
  width: 420px;
  max-width: calc(100vw - 32px);
  max-height: calc(100vh - 32px);
  overflow-y: auto;
  padding: 16px 20px 12px;
  background: var(--sheet);
  border: 1px solid var(--rule);
  border-radius: var(--radius);
  box-shadow: var(--shadow-panel);
  display: flex;
  flex-direction: column;
  gap: 12px;
  animation: panel-in 150ms ease-out both;
}
.settings-panel__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.settings-panel__header h2 {
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 0.02em;
}
.settings-panel__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  color: var(--ink-2);
  border-radius: var(--radius);
}
.settings-panel__close:hover {
  color: var(--ink);
  background: var(--sheet-recess);
}

.settings-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.settings-group__title {
  font-family: var(--mono);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: var(--ink-3);
}
.settings-field__label {
  font-size: 12px;
  color: var(--ink-2);
}
.settings-panel__row {
  display: flex;
  gap: 8px;
  align-items: center;
}
.settings-panel__input {
  flex: 1;
  min-width: 0;
  padding: 8px 10px;
  background: var(--sheet-recess);
  border: 1px solid var(--rule);
  border-radius: var(--radius);
  font-family: var(--mono);
  font-size: 13px;
  color: var(--ink);
  transition:
    border-color 120ms ease,
    box-shadow 120ms ease;
}
.settings-panel__input:focus {
  border-color: var(--blue);
  box-shadow: 0 0 0 2px var(--blue-ring);
  outline: none;
}
.settings-panel__input.is-recording {
  background: var(--blue-soft);
  border-color: var(--blue);
}

.settings-panel__hint {
  font-size: 12px;
  line-height: 1.5;
  color: var(--ink-3);
  max-width: 46ch;
}
.settings-panel__error {
  font-size: 13px;
  line-height: 1.5;
  color: var(--danger);
  word-break: break-word;
  background: var(--danger-soft);
  border: 1px solid rgba(179, 38, 30, 0.3);
  border-radius: var(--radius);
  padding: 7px 9px;
}
.settings-panel__flash {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 13px;
  font-weight: 500;
  color: var(--ok);
  background: var(--ok-soft);
  border: 1px solid rgba(28, 107, 69, 0.28);
  padding: 4px 10px;
  border-radius: var(--radius);
  animation: fade-in 150ms ease-out both;
}
.settings-panel__actions {
  display: flex;
  gap: 8px;
  align-items: center;
  padding-top: 2px;
}
.settings-panel__rule {
  border: none;
  border-top: 1px solid var(--rule);
  margin: 0;
}
.settings-panel__toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--ink);
  cursor: pointer;
}
.checkbox {
  width: 15px;
  height: 15px;
  accent-color: var(--ink);
  cursor: pointer;
  flex: none;
}
.settings-panel__foot {
  border-top: 1px solid var(--rule);
  padding-top: 10px;
  text-align: right;
  font-family: var(--mono);
  font-size: 12px;
  color: var(--ink-3);
}
</style>
