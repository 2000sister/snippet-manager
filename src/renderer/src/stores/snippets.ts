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

  /** 进行中的全量拉取；并发调用复用同一次请求，避免旧响应覆盖新列表 */
  let inflight: Promise<void> | null = null

  /**
   * 飞行期间又收到了刷新请求。
   * 只复用旧请求会把这次刷新吞掉：旧请求的响应可能是在数据变更之前生成的，
   * 等它落地后列表仍是旧的。这里记下待补标记，在当前请求结束后再补一次。
   */
  let pendingReload = false

  /** 从主进程加载全部片段 */
  async function load(): Promise<void> {
    if (inflight) {
      pendingReload = true
      return inflight
    }

    inflight = window.api.snippet
      .list()
      .then((list) => {
        snippets.value = list
      })
      .finally(() => {
        inflight = null
        if (pendingReload) {
          pendingReload = false
          // 补拉一次；这里没有调用方等它，故必须自带 catch，避免 unhandled rejection
          void load().catch((err) => {
            console.warn('[snippets] 补拉列表失败：', err)
          })
        }
      })

    return inflight
  }

  /** 新建片段，插入到列表头部（最新优先） */
  async function create(input: SnippetInput): Promise<Snippet> {
    const s = await window.api.snippet.create(input)
    snippets.value = [s, ...snippets.value]
    return s
  }

  /**
   * 更新片段：主进程 list 按 updatedAt 降序，被改动的项时间最新，
   * 因此移到列表头部，保持与下一次全量拉取后的顺序一致。
   */
  async function update(id: string, patch: SnippetPatch): Promise<Snippet> {
    const s = await window.api.snippet.update(id, patch)
    snippets.value = [s, ...snippets.value.filter((x) => x.id !== id)]
    return s
  }

  /**
   * 删除片段。
   * 无论主进程是否真的删掉一条都本地过滤：本地列表必须与主进程状态一致，
   * 否则「已被其它窗口删掉」的条目会残留在列表里，看起来像是删不掉。
   * 返回值 removed 只用于让视图层给出准确提示。
   */
  async function remove(id: string): Promise<boolean> {
    const { removed } = await window.api.snippet.remove(id)
    snippets.value = snippets.value.filter((x) => x.id !== id)
    return removed
  }

  /**
   * 撤销删除：按原 id 加回并按 updatedAt 降序重排（与主进程 list 语义一致）
   */
  async function restore(snippet: Snippet): Promise<void> {
    // 传入的 snippet 来自 reactive 列表或 ref，元素是响应式 Proxy。
    // Proxy 无法 structured clone，直接经 IPC 传会报 "An object could not be cloned."
    // （同 Manager.save 里 tags 的坑），这里先解包成普通对象再发。
    const plain: Snippet = { ...snippet, tags: [...snippet.tags] }
    await window.api.snippet.restore(plain)
    snippets.value = [
      plain,
      ...snippets.value.filter((x) => x.id !== plain.id)
    ]
  }

  /**
   * 记录一次复制：先在主进程累加，再本地同步累加 copyCount / lastCopiedAt。
   * 思路：不重排列表。主进程刻意不改 updatedAt，故本地也不动顺序；
   * 若这里擅自重排，本窗口会与下一次全量拉取的顺序打架，界面跳一下。
   */
  async function recordCopy(id: string): Promise<void> {
    await window.api.snippet.recordCopy(id)
    const target = snippets.value.find((s) => s.id === id)
    if (target) {
      target.copyCount = (target.copyCount ?? 0) + 1
      target.lastCopiedAt = Date.now()
    }
  }

  return { snippets, load, create, update, remove, restore, recordCopy }
})
