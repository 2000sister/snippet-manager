<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * 应用内确认弹窗 —— 替代原生 confirm()，沿用图纸语言。
 * 键盘：Esc 取消；Tab 在两个按钮间循环；打开时焦点落在「取消」（破坏性操作的安全默认）。
 */
const props = defineProps<{
  message: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
}>()

const emit = defineEmits<{ confirm: []; cancel: [] }>()

const panelRef = ref<HTMLDivElement | null>(null)
const cancelBtn = ref<HTMLButtonElement | null>(null)
let previouslyFocused: HTMLElement | null = null

function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault()
    e.stopPropagation()
    emit('cancel')
    return
  }
  if (e.key === 'Tab') {
    const buttons = panelRef.value?.querySelectorAll<HTMLButtonElement>('button')
    if (!buttons || buttons.length === 0) return
    const first = buttons[0]
    const last = buttons[buttons.length - 1]
    const active = document.activeElement
    if (e.shiftKey && active === first) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && active === last) {
      e.preventDefault()
      first.focus()
    }
  }
}

onMounted(() => {
  previouslyFocused = document.activeElement as HTMLElement | null
  void nextTick(() => cancelBtn.value?.focus())
})

onBeforeUnmount(() => {
  previouslyFocused?.focus?.()
})
</script>

<template>
  <div class="confirm-mask" @click.self="emit('cancel')">
    <div
      ref="panelRef"
      class="confirm"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-message"
      @keydown="onKeydown"
    >
      <p id="confirm-message" class="confirm__message">{{ props.message }}</p>
      <div class="confirm__actions">
        <button ref="cancelBtn" type="button" class="btn" @click="emit('cancel')">
          {{ props.cancelLabel ?? '取消' }}
        </button>
        <button
          type="button"
          class="btn"
          :class="props.danger ? 'btn--danger-solid' : 'btn--primary'"
          @click="emit('confirm')"
        >
          {{ props.confirmLabel ?? '确认' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.confirm-mask {
  position: fixed;
  inset: 0;
  z-index: 1100;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(22, 24, 28, 0.28);
  animation: fade-in 140ms ease-out both;
}
.confirm {
  width: 380px;
  max-width: calc(100vw - 32px);
  padding: 20px 20px 16px;
  background: var(--sheet);
  border: 1px solid var(--rule);
  border-radius: var(--radius);
  box-shadow: var(--shadow-panel);
  display: flex;
  flex-direction: column;
  gap: 16px;
  animation: panel-in 140ms ease-out both;
}
.confirm__message {
  font-size: 14px;
  line-height: 1.6;
  color: var(--ink);
  word-break: break-word;
}
.confirm__actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
