import type { Snippet, SearchResult } from './types'

/**
 * 代码片段搜索 —— 加权关键字匹配算法
 *
 * 设计思路（类 TF 字段加权相关性打分）：
 * 1. 查询按空白分词为多个 term，每个 term 必须在某片段中命中才算候选（AND 语义）。
 * 2. 不同字段命中赋予不同权重：title > tags > description > content。
 * 3. 单字段内按命中位置区分：整词相等 > 词边界前缀 > 普通子串。
 * 4. 最终按总分降序（同分则置顶优先）、再按更新时间降序排序，
 *    保证最相关且最新（或用户显式置顶）的片段优先。
 */

/** 将查询字符串切分为小写搜索词（按空白拆分，过滤空串） */
function tokenize(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
}

/**
 * 计算单个 term 在某字段文本中的原始命中分（未乘字段权重）。
 * - 整词完全相等：100（最高，最精确）
 * - 词边界开头（前缀匹配）：70
 * - 普通子串：40
 * - 未命中：0
 *
 * 思路：词边界前缀比一般子串更能体现意图匹配（如搜 "auth" 命中 "authService"
 * 优于命中 "oauth"），故给予更高分。
 */
function scoreTermInField(term: string, field: string): number {
  if (!field) return 0
  const text = field.toLowerCase()
  if (text === term) return 100
  const idx = text.indexOf(term)
  if (idx === -1) return 0
  // 词边界判定：命中起始位置为 0，或前一字符为分隔符
  const isPrefixBoundary =
    idx === 0 || /[\s\-_/.]/.test(text[idx - 1])
  return isPrefixBoundary ? 70 : 40
}

/**
 * 对单个片段按所有 term 计算总分。
 * 思路：累加每个 term 在各字段的加权得分；若任一 term 完全无命中，
 * 则整体得分为 0（AND 语义：所有关键词都需至少一处命中）。
 */
function scoreSnippet(snippet: Snippet, terms: string[]): number {
  let total = 0
  let allHit = true

  for (const term of terms) {
    // 字段权重：title ×3、tags ×2（逐标签累加）、description ×1、content ×0.5
    const titleScore = scoreTermInField(term, snippet.title) * 3
    const tagScore = snippet.tags.reduce(
      (sum, tag) => sum + scoreTermInField(term, tag) * 2,
      0
    )
    const descScore = snippet.description
      ? scoreTermInField(term, snippet.description) * 1
      : 0
    const contentScore = scoreTermInField(term, snippet.content) * 0.5

    const termScore = titleScore + tagScore + descScore + contentScore
    if (termScore === 0) allHit = false
    total += termScore
  }

  return allHit ? total : 0
}

/**
 * 默认排序比较器：置顶优先，其次按更新时间降序。
 * 思路：置顶是用户显式声明的「常用」，必须压过时间新鲜度；
 * 而置顶只影响顺序，不参与打分（score 仍由匹配质量单独决定）。
 * 抽成单独函数，使空查询与关键词查询两路排序共用同一份口径。
 */
function compareDefault(a: SearchResult, b: SearchResult): number {
  const pinDiff =
    Number(b.snippet.pinned === true) - Number(a.snippet.pinned === true)
  return pinDiff || b.snippet.updatedAt - a.snippet.updatedAt
}

/**
 * 搜索入口：对全部片段打分并返回排序后的结果列表。
 * - 空查询：返回全部片段，置顶在前，其次按更新时间降序（最近更新的优先）。
 * - 有关键字：仅保留得分 > 0 的片段，按得分降序；同分时置顶优先，再按更新时间降序。
 */
export function searchSnippets(
  snippets: Snippet[],
  query: string
): SearchResult[] {
  const terms = tokenize(query)

  if (terms.length === 0) {
    return snippets
      .map((snippet) => ({ snippet, score: 0 }))
      .sort(compareDefault)
  }

  return snippets
    .map((snippet) => ({ snippet, score: scoreSnippet(snippet, terms) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || compareDefault(a, b))
}
