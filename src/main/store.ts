import { app } from 'electron'
import { promises as fs } from 'fs'
import { dirname, join } from 'path'
import { randomUUID } from 'crypto'
import type {
  Snippet,
  SnippetInput,
  SnippetPatch,
  StoreData
} from '../shared/types'

/**
 * 片段持久化存储 —— 基于 userData 目录下的 JSON 文件
 *
 * 设计思路：
 * - 采用「内存缓存 + 写穿」策略：启动时一次性读入内存，CRUD 直接操作缓存，
 *   修改后异步写回磁盘，兼顾读取性能与持久化。
 * - 写入采用「临时文件 + rename」原子写，避免写入中途崩溃导致文件损坏。
 */

/** 存储文件路径（懒求值，确保 app 已加载） */
function storeFile(): string {
  return join(app.getPath('userData'), 'snippets.json')
}

/** 默认空存储 */
const EMPTY: StoreData = { version: 1, snippets: [] }

/** 内存缓存，启动后由 initStore 填充 */
let cache: StoreData | null = null

/**
 * 从磁盘读取存储；文件不存在或解析失败时返回空存储。
 * 思路：容错读取，保证首次启动或文件损坏时不致崩溃。
 */
async function readStore(): Promise<StoreData> {
  try {
    const raw = await fs.readFile(storeFile(), 'utf-8')
    const data = JSON.parse(raw) as Partial<StoreData>
    if (!data || !Array.isArray(data.snippets)) return { ...EMPTY }
    return { version: data.version ?? 1, snippets: data.snippets }
  } catch {
    return { ...EMPTY }
  }
}

/**
 * 原子写回磁盘：先写临时文件，再 rename 覆盖目标文件。
 * 思路：同文件系统上 rename 是原子操作，可避免「写到一半」的损坏态。
 */
async function writeStore(data: StoreData): Promise<void> {
  const file = storeFile()
  const tmp = `${file}.tmp`
  await fs.mkdir(dirname(file), { recursive: true })
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf-8')
  await fs.rename(tmp, file)
}

/** 应用启动时调用：读入内存缓存 */
export async function initStore(): Promise<void> {
  cache = await readStore()
}

/** 写穿：把当前缓存落盘 */
async function flush(): Promise<void> {
  if (cache) await writeStore(cache)
}

/** 返回全部片段（按更新时间降序，便于渲染层默认展示） */
export async function listSnippets(): Promise<Snippet[]> {
  if (!cache) cache = await readStore()
  return [...cache.snippets].sort((a, b) => b.updatedAt - a.updatedAt)
}

/** 新建片段：补全 id 与时间戳后写入缓存并落盘 */
export async function createSnippet(input: SnippetInput): Promise<Snippet> {
  if (!cache) cache = await readStore()
  const now = Date.now()
  const snippet: Snippet = {
    id: randomUUID(),
    title: input.title,
    language: input.language,
    tags: input.tags ?? [],
    description: input.description,
    content: input.content,
    createdAt: now,
    updatedAt: now
  }
  cache.snippets.push(snippet)
  await flush()
  return snippet
}

/** 更新片段：合并补丁并刷新 updatedAt；找不到则抛错 */
export async function updateSnippet(
  id: string,
  patch: SnippetPatch
): Promise<Snippet> {
  if (!cache) cache = await readStore()
  const idx = cache.snippets.findIndex((s) => s.id === id)
  if (idx === -1) throw new Error(`Snippet not found: ${id}`)
  const updated: Snippet = {
    ...cache.snippets[idx],
    ...patch,
    id, // 防止 patch 篡改 id
    updatedAt: Date.now()
  }
  cache.snippets[idx] = updated
  await flush()
  return updated
}

/** 删除片段；找不到则忽略 */
export async function removeSnippet(id: string): Promise<void> {
  if (!cache) cache = await readStore()
  const before = cache.snippets.length
  cache.snippets = cache.snippets.filter((s) => s.id !== id)
  if (cache.snippets.length !== before) await flush()
}
