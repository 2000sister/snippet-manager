<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, nextTick } from 'vue'

/**
 * 设置面板 —— 「唤起快捷键」与「复制后保留搜索窗」
 *
 * 设计思路（F2）：快捷键由用户在面板里重新录制，保存即生效；
 * 保存失败必须把主进程抛回的错误显示在面板内（D3 的用户可见化落点），
 * 不允许静默失败 —— 否则用户以为改了，实际旧键还在生效。
 *
 * 面板自带 position: fixed 蒙层，不依赖父级布局，避免污染 Manager 的样式。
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
let flashTimer: ReturnType<typeof setTimeout> | null = null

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
function onKeydown(e: KeyboardEvent): void {
  if (!recording.value) return
  e.preventDefault()
  e.stopPropagation()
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
    // 保存失败：磁盘与生效绑定都还是旧值，面板展示值保持旧值不变
    error.value = toMessage(err)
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

onMounted(() => {
  void load()
})
onBeforeUnmount(() => {
  if (flashTimer) clearTimeout(flashTimer)
})
</script>

<template>
  <div class="settings-mask" @click.self="emit('close')">
    <div class="settings-panel">
      <header class="settings-panel__header">
        <h2>设置</h2>
        <button class="settings-panel__close" title="关闭" @click="emit('close')">
          ×
        </button>
      </header>

      <label class="settings-panel__label">唤起快捷键</label>
      <div class="settings-panel__row">
        <input
          ref="recorderRef"
          class="settings-panel__input"
          :value="recording ? draft : currentShortcut"
          :placeholder="recording ? '按下 Ctrl/Alt/Shift/Meta + 主键…' : '未设置'"
          readonly
          spellcheck="false"
          @keydown="onKeydown"
          @click="recording && recorderRef?.focus()"
        />
        <button class="btn" :disabled="saving" @click="startRecording">
          {{ recording ? '录制中…' : '重新录制' }}
        </button>
      </div>
      <p v-if="recording" class="settings-panel__hint">{{ recordHint }}</p>
      <p v-if="error" class="settings-panel__error">{{ error }}</p>

      <div class="settings-panel__actions">
        <button
          class="btn btn--primary"
          :disabled="!draft || saving"
          @click="save(draft)"
        >
          保存
        </button>
        <button class="btn" :disabled="saving" @click="save(DEFAULT_SHORTCUT)">
          恢复默认
        </button>
        <span v-if="flashMsg" class="settings-panel__flash">{{ flashMsg }}</span>
      </div>

      <label class="settings-panel__toggle">
        <input
          type="checkbox"
          :checked="keepOpen"
          :disabled="saving"
          @change="toggleKeepOpen"
        />
        <span>复制片段后保留搜索窗</span>
      </label>
      <p class="settings-panel__hint">
        开启后，在搜索面板回车复制不会关闭窗口，便于连续取用多个片段。
      </p>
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
  background: rgba(31, 35, 41, 0.28);
}

.settings-panel {
  width: 380px;
  padding: 18px 20px 16px;
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.settings-panel__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.settings-panel__header h2 {
  font-size: 15px;
  font-weight: 600;
}
.settings-panel__close {
  font-size: 18px;
  line-height: 1;
  color: var(--text-dim);
  padding: 0 2px;
}
.settings-panel__close:hover {
  color: var(--danger);
}

.settings-panel__label {
  font-size: 12px;
  color: var(--text-dim);
  margin-top: 4px;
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
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 6px;
  font-family: var(--mono);
  font-size: 12.5px;
}
.settings-panel__input:focus {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.settings-panel__hint {
  font-size: 12px;
  color: var(--text-faint);
}
/* 设置项开关行：复用面板已有的 flex 行布局思路，只补勾选所需的指针与间距 */
.settings-panel__toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
  font-size: 13px;
  cursor: pointer;
}
.settings-panel__error {
  font-size: 12.5px;
  color: var(--danger);
  word-break: break-all;
}
.settings-panel__flash {
  margin-left: auto;
  font-size: 13px;
  color: var(--accent);
  background: var(--accent-soft);
  padding: 4px 12px;
  border-radius: 6px;
}

.settings-panel__actions {
  display: flex;
  gap: 10px;
  align-items: center;
  padding-top: 4px;
}
.btn {
  padding: 8px 16px;
  border-radius: 6px;
  border: 1px solid var(--border);
  background: var(--bg-elevated);
  font-size: 13px;
  white-space: nowrap;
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
</style>
