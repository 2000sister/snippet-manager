<script setup lang="ts">
import { computed } from 'vue'
import { highlightCode } from '../utils/highlight'

const props = defineProps<{
  code: string
  language: string
}>()

/** 语法高亮 HTML（口径与编辑器叠层高亮一致） */
const html = computed(() => highlightCode(props.code, props.language))
</script>

<template>
  <pre class="code-block"><code :class="`language-${language}`" v-html="html"></code></pre>
</template>

<style scoped>
/* 预览窗口：长行软换行而不是被裁掉，内容永远不需要横向滚动去找 */
.code-block {
  margin: 0;
  font-family: var(--mono);
  font-size: 13px;
  line-height: 1.65;
  color: var(--ink);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  word-break: break-word;
  tab-size: 2;
  background: transparent;
}
.code-block code {
  font-family: inherit;
  background: transparent;
  padding: 0;
}
</style>
