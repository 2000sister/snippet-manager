<script setup lang="ts">
import { computed } from 'vue'
import hljs from 'highlight.js/lib/common'
import 'highlight.js/styles/github-dark.css'

const props = defineProps<{
  code: string
  language: string
}>()

/**
 * 生成语法高亮 HTML。
 * 思路：优先用指定语言高亮；语言未注册或高亮异常时回退为转义纯文本，
 * 避免抛错导致整块代码不显示。
 */
const html = computed(() => {
  if (props.language && hljs.getLanguage(props.language)) {
    try {
      return hljs.highlight(props.code, { language: props.language }).value
    } catch {
      // 高亮异常：回退纯文本
    }
  }
  return escapeHtml(props.code)
})

/** HTML 转义，防止代码内容被当作 HTML 解析 */
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}
</script>

<template>
  <pre class="code-block"><code v-html="html" :class="`language-${language}`"></code></pre>
</template>

<style scoped>
.code-block {
  margin: 0;
  padding: 12px 14px;
  background: #0d1117;
  border-radius: 8px;
  overflow: auto;
  font-family: var(--mono);
  font-size: 12.5px;
  line-height: 1.6;
  white-space: pre;
}
.code-block code {
  font-family: inherit;
  background: transparent;
  padding: 0;
}
</style>
