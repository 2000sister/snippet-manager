import { SNIPPET_LANGUAGES } from '../shared/types'
import type { SnippetInput, SnippetPatch, SnippetLanguage } from '../shared/types'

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
}
