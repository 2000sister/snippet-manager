export interface MatchPart {
  text: string
  hit: boolean
}

/**
 * 按搜索词切分文本，使命中的片段可以高亮显示。
 * 与 shared/search 的规则一致：查询按空白分词，每个词按大小写不敏感的子串命中。
 * 返回按原顺序拼接的分段数组；无查询或空文本时只返回一段原文。
 */
export function splitMatches(text: string, query: string): MatchPart[] {
  const terms = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
  if (!terms.length || !text) return [{ text, hit: false }]

  const lower = text.toLowerCase()
  const mask = new Array<boolean>(text.length).fill(false)
  for (const term of terms) {
    let from = 0
    while (from <= lower.length - term.length) {
      const idx = lower.indexOf(term, from)
      if (idx === -1) break
      for (let i = idx; i < idx + term.length; i++) mask[i] = true
      from = idx + term.length
    }
  }

  const parts: MatchPart[] = []
  let start = 0
  for (let i = 1; i <= text.length; i++) {
    if (i === text.length || mask[i] !== mask[start]) {
      parts.push({ text: text.slice(start, i), hit: mask[start] })
      start = i
    }
  }
  return parts
}
