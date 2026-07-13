import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { Snippet, SnippetInput, SnippetPatch } from '@shared/types'

/**
 * 片段状态管理（Pinia composition 风格）
 *
 * 设计思路：渲染层持有全量片段的内存副本，CRUD 经 IPC 落到主进程，
 * 成功后同步更新本地副本，保证 UI 即时响应、无需重新拉取全量。
 */
export const useSnippetStore = defineStore('snippets', () => {
  const snippets = ref<Snippet[]>([])
  const loading = ref(false)

  /** 从主进程加载全部片段 */
  async function load(): Promise<void> {
    loading.value = true
    try {
      snippets.value = await window.api.snippet.list()
    } finally {
      loading.value = false
    }
  }

  /** 新建片段，插入到列表头部（最新优先） */
  async function create(input: SnippetInput): Promise<Snippet> {
    const s = await window.api.snippet.create(input)
    snippets.value = [s, ...snippets.value]
    return s
  }

  /** 更新片段，就地替换并保持列表顺序 */
  async function update(id: string, patch: SnippetPatch): Promise<Snippet> {
    const s = await window.api.snippet.update(id, patch)
    const i = snippets.value.findIndex((x) => x.id === id)
    if (i !== -1) snippets.value[i] = s
    return s
  }

  /** 删除片段 */
  async function remove(id: string): Promise<void> {
    await window.api.snippet.remove(id)
    snippets.value = snippets.value.filter((x) => x.id !== id)
  }

  return { snippets, loading, load, create, update, remove }
})
