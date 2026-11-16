import { app } from 'electron'
import { promises as fs } from 'fs'
import { basename, dirname, join } from 'path'
import { randomUUID } from 'crypto'
import { writeJsonAtomic } from './atomic-write'
import { normalizeSnippet } from './validate'
import type {
  ImportResult,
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
 *   修改后写回磁盘，兼顾读取性能与持久化。
 * - 两级串行队列：opChain 把每次「读-改-写」整段串起来（仅串行化写盘不足以防丢更新：
 *   并发 create 各自基于同一份旧数组构造新数组，后完成者会覆盖先完成者的新增）；
 *   writeChain 则只保证落盘按调用顺序进行。
 * - 写入走 atomic-write 的「临时文件 + rename」原子写（tmp 名带 UUID，并发写互不干扰），
 *   覆盖前先把现有文件复制为 snippets.json.bak（复制统计这一高频路径跳过备份，见 recordSnippetCopy）；解析失败的文件改名为
 *   snippets.corrupt-<时间戳>.json 留在同目录留证，不静默丢弃。
 * - 内存提交以「落盘成功」为前提：写失败时缓存保持旧值，不会出现「界面显示已保存、磁盘没落」的假一致。
 * - 磁盘数据不可全信：读取时逐条规范化，缺 id 的条目丢弃并告警（防手改 / 旧版本 / 混入脏数据）。
 */

/** 存储文件路径（懒求值，确保 app 已加载） */
function storeFile(): string {
  return join(app.getPath('userData'), 'snippets.json')
}

/** 默认空存储；每次取用都新建，避免调用方原地改动共享数组 */
function emptyStore(): StoreData {
  return { version: 1, snippets: [] }
}

/** 内存缓存，启动后由 initStore 填充 */
let cache: StoreData | null = null

/** 最近一次读盘时被丢弃的记录条数（供 UI 提示，读一次即清零） */
let droppedOnLoad = 0

/** 串行写队列：保证任意时刻只有一次落盘在飞，且按调用顺序完成 */
let writeChain: Promise<void> = Promise.resolve()

/**
 * 操作串行队列（区别于 writeChain 的「写盘串行」）。
 * 仅仅串行化落盘不足以防丢更新：并发 create 各自基于同一份旧数组构造新数组，
 * 后完成者会把先完成者的新增覆盖掉。这里把「读-改-写」整段串起来。
 */
let opChain: Promise<unknown> = Promise.resolve()

/**
 * 串行执行一个读-改-写操作。
 * then(fn, fn) 的第二参保证前一个操作失败时后续仍能继续（失败不应卡死队列）。
 */
function serialize<T>(fn: () => Promise<T>): Promise<T> {
  const pending = opChain.then(fn, fn)
  opChain = pending.catch(() => {})
  return pending
}

/** 确保缓存已填充（懒加载） */
async function ensureCache(): Promise<StoreData> {
  if (!cache) cache = await readStore()
  return cache
}

/**
 * 读取存储；文件不存在（首次启动）返回空库；内容损坏时先备份留证再以空库启动。
 * 思路：首次启动的「没有文件」与真实的「文件坏了」必须区分开 ——
 * 前者静默走默认值，后者绝不能静默丢弃用户数据，必须改名留证并留下可见日志。
 * 而「文件能解析但个别记录不像片段」属于局部脏数据，只跳过那几条并告警，
 * 不能升级成整库损坏（那会把用户其余正常片段一起挪走）。
 */
async function readStore(): Promise<StoreData> {
  const file = storeFile()
  try {
    const raw = await fs.readFile(file, 'utf-8')
    const data = JSON.parse(raw) as Partial<StoreData>
    if (!data || !Array.isArray(data.snippets)) throw new Error('invalid store shape')

    const snippets: Snippet[] = []
    let dropped = 0
    for (const entry of data.snippets as unknown[]) {
      const snippet = normalizeSnippet(entry)
      if (snippet) snippets.push(snippet)
      else dropped += 1
    }
    // 无论是否为零都覆盖：droppedOnLoad 只描述「最近一次读盘」的结果，
    // 上一次读到的坏记录数不能残留到本次（否则提示会张冠李戴）
    droppedOnLoad = dropped
    if (dropped > 0) {
      console.warn(`[store] 读取到 ${dropped} 条无法识别的片段记录，已跳过`)
    }

    return { version: data.version ?? 1, snippets }
  } catch (err) {
    // ENOENT = 首次启动的正常路径，不算损坏：直接空库，不备份、不打 error
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return emptyStore()

    // 坏文件：改名为 snippets.corrupt-<时间戳>.json 留在同目录，供用户/后续排查找回
    const corrupt = join(
      dirname(file),
      `${basename(file, '.json')}.corrupt-${Date.now()}.json`
    )
    let corruptName = '<备份失败>'
    try {
      await fs.rename(file, corrupt)
      corruptName = basename(corrupt)
    } catch (renameErr) {
      // 备份失败不阻断启动，但要把失败本身也记下来
      console.error('[store] snippets.json 损坏文件备份失败：', renameErr)
    }
    console.error(
      `[store] snippets.json 解析失败，已备份为 ${corruptName}，本次以空库启动`
    )
    return emptyStore()
  }
}

/**
 * 覆盖前留一手：目标文件已存在时先复制一份 snippets.json.bak。
 * 思路：原子写只保证「不出现半截文件」，但无法防住「一次错误写入覆盖掉好数据」；
 * 备份失败只告警不阻断，避免因备份问题导致正常保存也失败。
 */
async function backupStore(file: string): Promise<void> {
  try {
    await fs.copyFile(file, `${file}.bak`)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.warn('[store] snippets.json 备份失败（继续写入）：', err)
    }
  }
}

/** 写入选项：skipBackup 为 true 时不做 `.bak` 复制 */
interface WriteOptions {
  /** 跳过 `.bak` 备份。仅用于「即使写失败也不丢用户数据」的路径，如复制统计 */
  skipBackup?: boolean
}

/** 落盘：默认先留备份再走原子写；skipBackup 路径直接原子写 */
async function writeStore(data: StoreData, options?: WriteOptions): Promise<void> {
  const file = storeFile()
  if (!options?.skipBackup) await backupStore(file)
  await writeJsonAtomic(file, data)
}

/**
 * 写穿：把给定数据快照排进串行队列并落盘。
 *
 * 为什么快照必须在「入队时」同步捕获：
 * 队列是异步的，若等真正执行时才读全局 cache，后一次写会带上「前一次写之后」的内存变化，
 * 两次写的顺序语义就错乱了。这里当场做一次浅复制（Snippet 对象只整体替换、不原地改）。
 *
 * 为什么链条用 catch 吞错：
 * flush 返回的 promise 必须把真实失败传给调用方（写失败不能改内存），
 * 但队列本身要继续可用，否则一次失败会让后续所有写入连锁 reject。
 */
function flush(data: StoreData, options?: WriteOptions): Promise<void> {
  const snapshot: StoreData = { version: data.version, snippets: [...data.snippets] }
  const pending = writeChain.then(() => writeStore(snapshot, options))
  writeChain = pending.catch(() => {})
  return pending
}

/**
 * 提交片段变更：先把新数组落盘，成功后才写回内存。
 * 为什么顺序不能反：先改内存再落盘时，一旦写失败，内存里已经是「磁盘上不存在」的状态，
 * 界面照常显示成功，重启后数据丢失。
 */
async function commitSnippets(next: Snippet[], options?: WriteOptions): Promise<void> {
  const current = await ensureCache()
  await flush({ version: current.version, snippets: next }, options)
  current.snippets = next
}

/** 应用启动时调用：读入内存缓存 */
export async function initStore(): Promise<void> {
  cache = await readStore()
}

/**
 * 取出并清零「读盘时被丢弃的记录数」。
 * 用一次性消费而不是纯读取：Manager 每次打开都会查一次，永久返回非零会让提示反复出现。
 */
export function consumeDroppedOnLoad(): number {
  const count = droppedOnLoad
  droppedOnLoad = 0
  return count
}

/** 返回全部片段（按更新时间降序，便于渲染层默认展示） */
export async function listSnippets(): Promise<Snippet[]> {
  const current = await ensureCache()
  return [...current.snippets].sort((a, b) => b.updatedAt - a.updatedAt)
}

/** 新建片段：补全 id 与时间戳，落盘成功后才进入缓存 */
export function createSnippet(input: SnippetInput): Promise<Snippet> {
  return serialize(async () => {
    const current = await ensureCache()
    const now = Date.now()
    const snippet: Snippet = {
      id: randomUUID(),
      title: input.title,
      language: input.language,
      tags: input.tags ?? [],
      description: input.description,
      content: input.content,
      createdAt: now,
      updatedAt: now,
      pinned: input.pinned ?? false,
      copyCount: 0,
      lastCopiedAt: undefined
    }
    await commitSnippets([...current.snippets, snippet])
    return snippet
  })
}

/**
 * 更新片段：按白名单逐字段合并补丁并刷新 updatedAt；找不到则抛错。
 * 思路：不把补丁整体展开后合并，避免运行时传入的额外字段（如伪造的 id / createdAt）混进存储。
 */
export function updateSnippet(
  id: string,
  patch: SnippetPatch
): Promise<Snippet> {
  return serialize(async () => {
    const current = await ensureCache()
    const idx = current.snippets.findIndex((s) => s.id === id)
    if (idx === -1) throw new Error(`Snippet not found: ${id}`)
    const prev = current.snippets[idx]
    const updated: Snippet = {
      id: prev.id, // 只读：不接受外部改写
      title: patch.title ?? prev.title,
      language: patch.language ?? prev.language,
      tags: patch.tags ?? prev.tags,
      // 渲染层用「属性存在、值为 undefined」表达「清空说明」，故必须用 in 判断而非 ??
      description: 'description' in patch ? patch.description : prev.description,
      content: patch.content ?? prev.content,
      createdAt: prev.createdAt, // 只读：不接受外部改写
      updatedAt: Date.now(),
      // 置顶可经普通更新通道切换；补丁里「存在但为 undefined」时回落旧值，避免把置顶误清掉
      pinned: 'pinned' in patch ? (patch.pinned ?? prev.pinned) : prev.pinned,
      copyCount: prev.copyCount, // 只读，不接受外部改写
      lastCopiedAt: prev.lastCopiedAt // 只读
    }
    const next = [...current.snippets]
    next[idx] = updated
    await commitSnippets(next)
    return updated
  })
}

/**
 * 删除片段；找不到则不写盘，保持幂等。
 * 返回是否真的删掉了一条：渲染层据此区分「删成功」与「已被其它窗口删掉」。
 */
export function removeSnippet(id: string): Promise<{ removed: boolean }> {
  return serialize(async () => {
    const current = await ensureCache()
    if (!current.snippets.some((s) => s.id === id)) return { removed: false }
    await commitSnippets(current.snippets.filter((s) => s.id !== id))
    return { removed: true }
  })
}

/**
 * 撤销删除：按原 id 把片段加回列表；id 已存在时什么也不做（幂等）。
 * 思路：撤销发生在「删除已落盘之后」，不能依赖旧快照回滚整个列表——
 * 那期间可能有其它窗口的新增/修改，整体回滚会把它们一并丢掉。只把这一条插回列表头部。
 */
export function restoreSnippet(snippet: Snippet): Promise<void> {
  return serialize(async () => {
    const current = await ensureCache()
    if (current.snippets.some((s) => s.id === snippet.id)) return
    await commitSnippets([snippet, ...current.snippets])
  })
}

/**
 * 批量导入：按 id 去重，已存在的跳过；返回新增/跳过条数。
 * 思路：导入是「补数据」不是「覆盖」，同 id 视为同一条记录，不覆盖用户现有内容。
 * 新条目排在列表前面，与 list 的 updatedAt 降序语义在 UI 层对齐。
 */
export function importSnippets(items: Snippet[]): Promise<ImportResult> {
  return serialize(async () => {
    const current = await ensureCache()
    const existing = new Set(current.snippets.map((s) => s.id))
    const fresh = items.filter((s) => !existing.has(s.id))
    if (fresh.length) await commitSnippets([...fresh, ...current.snippets])
    return { imported: fresh.length, skipped: items.length - fresh.length }
  })
}

/**
 * 记录一次复制：只累加 copyCount 与刷新 lastCopiedAt，刻意不改 updatedAt。
 * 为什么不改 updatedAt：
 * 1. updatedAt 的语义是「内容被编辑」，复制并未改变内容；若每次复制都刷新它，
 *    置顶之外的默认顺序会变成「按最近复制」，用户只是查看/复制一遍就会打乱列表。
 * 2. 复制统计是高频动作，让它只影响 copyCount 与 lastCopiedAt，保持 updatedAt
 *    作为用户可理解的「我上次改这条的时间」。
 * 找不到该 id 时静默返回：复制本身已成功，统计记不上不应让用户看到报错。
 *
 * 为什么这条路径跳过 `.bak` 备份：
 * 1. 复制统计是最高频的写操作，每次复制都整份 copyFile + 原子写等于双倍 I/O；
 *    而它即使写失败也不损失用户数据（ID / 标题 / 内容都还是磁盘上的旧值，丢的只是计数）。
 * 2. 跳过备份还让 `.bak` 的语义更准确 —— 它保留「上一次用户编辑」的版本，
 *    而不是被复制计数这类噪声写入覆盖掉，真正需要回滚内容时才有据可依。
 */
export function recordSnippetCopy(id: string): Promise<void> {
  return serialize(async () => {
    const current = await ensureCache()
    const idx = current.snippets.findIndex((s) => s.id === id)
    if (idx === -1) return
    const prev = current.snippets[idx]
    const next = [...current.snippets]
    next[idx] = {
      ...prev,
      copyCount: (prev.copyCount ?? 0) + 1,
      lastCopiedAt: Date.now()
    }
    await commitSnippets(next, { skipBackup: true })
  })
}
