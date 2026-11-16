import { SNIPPET_LANGUAGES } from '../shared/types'
import type {
  Snippet,
  SnippetInput,
  SnippetPatch,
  SnippetLanguage
} from '../shared/types'

/**
 * 主进程入参校验 —— IPC 是渲染层可达的唯一数据入口，此处是落库前的最后一道闸门。
 *
 * 设计思路：
 * - 校验与规范化分离：本模块只判断合法性并抛出中文错误（经 IPC reject 回渲染层），
 *   不做 trim 等改写，避免「校验函数顺手改数据」导致调用方看到的和落库的不是一份值。
 * - 上限值按「用户手写片段」的真实量级设定，既挡住误操作/恶意灌数据，也不误伤正常内容。
 */

/** 标题最大长度 */
const MAX_TITLE_LENGTH = 200
/** 标签最多数量 */
const MAX_TAG_COUNT = 20
/** 单个标签最大长度 */
const MAX_TAG_LENGTH = 40
/** 说明最大长度 */
const MAX_DESCRIPTION_LENGTH = 500
/** 代码正文最大长度（长文件片段仍需可保存，故上限放得很宽） */
const MAX_CONTENT_LENGTH = 300_000

/** 语言是否合法（store 的 normalize 也复用此处，保证校验口径唯一） */
export function isSnippetLanguage(value: unknown): value is SnippetLanguage {
  return (
    typeof value === 'string' &&
    (SNIPPET_LANGUAGES as readonly string[]).includes(value)
  )
}

/** 标题：string、trim 后非空、长度受限 */
function checkTitle(value: unknown): void {
  if (typeof value !== 'string') throw new Error('片段标题必须是字符串')
  if (!value.trim()) throw new Error('片段标题不能为空')
  if (value.length > MAX_TITLE_LENGTH) {
    throw new Error(`标题过长（最多 ${MAX_TITLE_LENGTH} 字符）`)
  }
}

/** 语言：必须是 SNIPPET_LANGUAGES 之一 */
function checkLanguage(value: unknown): void {
  if (!isSnippetLanguage(value)) {
    throw new Error(`不支持的语言: ${String(value)}`)
  }
}

/** 标签：数组、数量受限、每项为非空且长度受限的字符串 */
function checkTags(value: unknown): void {
  if (!Array.isArray(value)) throw new Error('标签必须是数组')
  if (value.length > MAX_TAG_COUNT) {
    throw new Error(`标签数量过多（最多 ${MAX_TAG_COUNT} 个）`)
  }
  for (const tag of value) {
    if (typeof tag !== 'string') throw new Error('标签必须是字符串')
    if (!tag.trim()) throw new Error('标签不能为空')
    if (tag.length > MAX_TAG_LENGTH) {
      throw new Error(`标签过长（最多 ${MAX_TAG_LENGTH} 字符）: ${tag}`)
    }
  }
}

/** 说明：string 或 undefined（undefined 表示清空/未填） */
function checkDescription(value: unknown): void {
  if (value === undefined) return
  if (typeof value !== 'string') throw new Error('说明必须是字符串')
  if (value.length > MAX_DESCRIPTION_LENGTH) {
    throw new Error(`说明过长（最多 ${MAX_DESCRIPTION_LENGTH} 字符）`)
  }
}

/** 代码正文：string（允许空串），长度受限 */
function checkContent(value: unknown): void {
  if (typeof value !== 'string') throw new Error('代码内容必须是字符串')
  if (value.length > MAX_CONTENT_LENGTH) {
    throw new Error(`代码内容过长（最多 ${MAX_CONTENT_LENGTH} 字符）`)
  }
}

/**
 * 置顶标记：只接受 undefined 或布尔值。
 * 刻意不向「字符串 'true'」「1」妥协：这类脏值会在排序里被当真值误用，
 * 又会因 normalize 层归一成 false 而出现「设置成功但没生效」的诡异现象，
 * 故在入口直接拒绝，让调用方立刻看到问题。
 */
function checkPinned(value: unknown): void {
  if (value === undefined) return
  if (typeof value !== 'boolean') throw new Error('置顶标记必须是布尔值')
}

/** 校验并规范化新建片段的入参；不合法直接抛中文错误（会经 IPC reject 到渲染层） */
export function assertSnippetInput(input: unknown): asserts input is SnippetInput {
  if (typeof input !== 'object' || input === null) {
    throw new Error('片段数据格式非法')
  }
  const raw = input as Record<string, unknown>
  checkTitle(raw.title)
  checkLanguage(raw.language)
  checkTags(raw.tags)
  checkDescription(raw.description)
  checkContent(raw.content)
  // pinned 是新增的可选字段：只有显式提供了才校验，旧版调用方不带它照旧合法
  if ('pinned' in raw) checkPinned(raw.pinned)
}

/**
 * 校验更新补丁：只校验「存在的字段」，未提供的字段跳过。
 * 用 in 判断而非取值判断，因为 description 允许「属性存在、值为 undefined」表达清空。
 */
export function assertSnippetPatch(patch: unknown): asserts patch is SnippetPatch {
  if (typeof patch !== 'object' || patch === null) {
    throw new Error('片段补丁格式非法')
  }
  const raw = patch as Record<string, unknown>
  if ('title' in raw) checkTitle(raw.title)
  if ('language' in raw) checkLanguage(raw.language)
  if ('tags' in raw) checkTags(raw.tags)
  if ('description' in raw) checkDescription(raw.description)
  if ('content' in raw) checkContent(raw.content)
  if ('pinned' in raw) checkPinned(raw.pinned)
}

/**
 * 逐条规范化存储里的片段记录。
 * 思路：磁盘上的 JSON 可能被手改、被旧版本写坏、或混进非对象元素。
 * 结构上「有 id 就还能用」——缺字段用安全默认值补全；连 id 都没有则无法寻址，只能丢弃。
 * 返回 null 表示这条记录无法识别，由调用方统计丢弃数量。
 *
 * 放在 validate 而非 store：读盘与外部导入共用同一份归一逻辑，口径只维护一处。
 */
export function normalizeSnippet(raw: unknown): Snippet | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  if (typeof r.id !== 'string' || !r.id) return null
  const createdAt =
    typeof r.createdAt === 'number' && Number.isFinite(r.createdAt)
      ? r.createdAt
      : Date.now()
  const updatedAt =
    typeof r.updatedAt === 'number' && Number.isFinite(r.updatedAt)
      ? r.updatedAt
      : createdAt
  // 置顶：只有严格的 true 才算置顶。历史数据（无此字段）与脏值（'true' / 1）统一归为 false，
  // 避免字符串真值在不该排序时把片段抬到顶部。
  const pinned = r.pinned === true
  // 复制次数：非负有限数字才采纳，其余归零；向下取整后写入，保持计数语义干净
  const copyCount =
    typeof r.copyCount === 'number' &&
    Number.isFinite(r.copyCount) &&
    r.copyCount >= 0
      ? Math.floor(r.copyCount)
      : 0
  // 最近复制时间：可选字段，非法值直接丢弃（不编造时间，避免出现「从未复制却有时间」）
  const lastCopiedAt =
    typeof r.lastCopiedAt === 'number' && Number.isFinite(r.lastCopiedAt)
      ? r.lastCopiedAt
      : undefined
  return {
    id: r.id,
    title: typeof r.title === 'string' ? r.title : '',
    language: isSnippetLanguage(r.language) ? r.language : 'plaintext',
    tags: Array.isArray(r.tags)
      ? r.tags.filter((t): t is string => typeof t === 'string')
      : [],
    description: typeof r.description === 'string' ? r.description : undefined,
    content: typeof r.content === 'string' ? r.content : '',
    createdAt,
    updatedAt,
    pinned,
    copyCount,
    lastCopiedAt
  }
}

/**
 * 校验并规范化「外部导入」的完整片段记录；返回 null 表示这条记录不可用。
 * 先复用 normalizeSnippet 的默认值兜底，再叠加导入侧额外约束：
 * 导入不接受无标题片段（标题是搜索与列表展示的唯一可辨识入口，空标题条目在 UI 里无法认出）。
 */
export function normalizeImportedSnippet(raw: unknown): Snippet | null {
  const safe = normalizeSnippet(raw)
  if (!safe) return null
  if (!safe.title.trim()) return null
  return safe
}
