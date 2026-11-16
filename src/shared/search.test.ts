import { describe, it, expect } from 'vitest'
import { searchSnippets } from '@shared/search'
import type { Snippet } from '@shared/types'

/**
 * searchSnippets 单元测试 —— 覆盖加权打分与排序的全部约定行为
 *
 * 打分口径（源自 src/shared/search.ts）：
 * - 单字段内：整词相等 100 / 词边界前缀 70 / 普通子串 40 / 未命中 0
 * - 字段权重：title ×3、tags ×2（逐标签累加）、description ×1、content ×0.5
 * - 多词为 AND 语义：任一 term 无命中则整体得分归零并被过滤
 *
 * 断言尽量用「同一字段内的精确分数」而非魔数乱猜，
 * 这样一旦权重或分级被改动，用例能直接指出是哪一层语义塌了。
 */

/** 基准时间戳：避免用 Date.now()，保证 fixture 完全确定 */
const BASE_TIME = 1_700_000_000_000

let idSeed = 0

/** fixture 工厂：只填必要字段，其余用安全默认值，用例里只写关心的差异 */
function makeSnippet(overrides: Partial<Snippet> = {}): Snippet {
  idSeed += 1
  return {
    id: `snippet-${idSeed}`,
    title: '',
    language: 'plaintext',
    tags: [],
    description: undefined,
    content: '',
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
    ...overrides
  }
}

describe('searchSnippets', () => {
  it('空查询返回全部片段，按 updatedAt 降序且 score 全为 0', () => {
    const older = makeSnippet({ title: 'old', updatedAt: BASE_TIME })
    const newer = makeSnippet({ title: 'new', updatedAt: BASE_TIME + 1000 })
    const middle = makeSnippet({ title: 'mid', updatedAt: BASE_TIME + 500 })

    const results = searchSnippets([older, newer, middle], '')

    expect(results).toHaveLength(3)
    expect(results.map((r) => r.snippet.id)).toEqual([newer.id, middle.id, older.id])
    expect(results.every((r) => r.score === 0)).toBe(true)
  })

  it('纯空白查询等同于空查询', () => {
    const a = makeSnippet({ title: 'alpha', updatedAt: BASE_TIME + 200 })
    const b = makeSnippet({ title: 'beta', updatedAt: BASE_TIME })

    const results = searchSnippets([b, a], '   ')

    expect(results.map((r) => r.snippet.id)).toEqual([a.id, b.id])
    expect(results.every((r) => r.score === 0)).toBe(true)
  })

  it('无匹配时返回空数组', () => {
    const snippet = makeSnippet({
      title: 'vue composition api',
      tags: ['vue'],
      description: '响应式状态',
      content: 'const count = ref(0)'
    })

    expect(searchSnippets([snippet], 'kubernetes')).toEqual([])
  })

  it('命中 title 的得分高于仅命中 content', () => {
    const inTitle = makeSnippet({ title: 'auth', updatedAt: BASE_TIME })
    const inContent = makeSnippet({
      title: '无关标题',
      content: 'auth',
      updatedAt: BASE_TIME
    })

    const results = searchSnippets([inContent, inTitle], 'auth')

    expect(results).toHaveLength(2)
    expect(results[0].snippet.id).toBe(inTitle.id)
    // title 命中 100 × 3 = 300，content 恰好整词命中 100 × 0.5 = 50
    expect(results[0].score).toBe(300)
    expect(results[1].score).toBe(50)
  })

  it('同权重顺序：title > tags > description > content', () => {
    const byTitle = makeSnippet({ title: 'auth', updatedAt: BASE_TIME })
    const byTags = makeSnippet({ title: 'a', tags: ['auth'], updatedAt: BASE_TIME })
    const byDescription = makeSnippet({
      title: 'a',
      description: 'auth',
      updatedAt: BASE_TIME
    })
    const byContent = makeSnippet({ title: 'a', content: 'auth', updatedAt: BASE_TIME })

    const results = searchSnippets([byContent, byDescription, byTags, byTitle], 'auth')

    expect(results.map((r) => r.snippet.id)).toEqual([
      byTitle.id,
      byTags.id,
      byDescription.id,
      byContent.id
    ])
    // 逐层权重：300 / 200 / 100 / 50
    expect(results.map((r) => r.score)).toEqual([300, 200, 100, 50])
  })

  it('多词为 AND 语义：term 命中不同字段仍算命中', () => {
    const snippet = makeSnippet({ title: 'alpha', content: 'beta', updatedAt: BASE_TIME })

    const results = searchSnippets([snippet], 'alpha beta')

    expect(results).toHaveLength(1)
    expect(results[0].snippet.id).toBe(snippet.id)
    // alpha 命中 title 100 × 3 = 300；beta 命中 content 100 × 0.5 = 50
    expect(results[0].score).toBe(350)
  })

  it('多词为 AND 语义：任一 term 无命中即被过滤', () => {
    const snippet = makeSnippet({ title: 'alpha', content: 'beta', updatedAt: BASE_TIME })

    expect(searchSnippets([snippet], 'alpha gamma')).toEqual([])
    expect(searchSnippets([snippet], 'gamma beta')).toEqual([])
  })

  it('同字段内分级：整词相等 100 > 词边界前缀 70 > 普通子串 40', () => {
    // 前缀 / 子串差异只在 title 字段上验证，规避字段权重系数干扰
    const exact = makeSnippet({ title: 'auth', updatedAt: BASE_TIME })
    const boundary = makeSnippet({ title: 'authService', updatedAt: BASE_TIME })
    const middle = makeSnippet({ title: 'oauthClient', updatedAt: BASE_TIME })

    const results = searchSnippets([middle, boundary, exact], 'auth')

    expect(results.map((r) => r.snippet.id)).toEqual([exact.id, boundary.id, middle.id])
    // title 权重 ×3：100×3=300 / 70×3=210 / 40×3=120
    expect(results.map((r) => r.score)).toEqual([300, 210, 120])
  })

  it('分隔符后的命中同样算词边界前缀', () => {
    const afterDash = makeSnippet({ title: 'my-auth-token', updatedAt: BASE_TIME })
    const afterSpace = makeSnippet({ title: 'get auth token', updatedAt: BASE_TIME })
    const plainMiddle = makeSnippet({ title: 'xoauthy', updatedAt: BASE_TIME })

    const results = searchSnippets([plainMiddle, afterDash, afterSpace], 'auth')

    expect(results[0].score).toBe(210)
    expect(results[1].score).toBe(210)
    expect(results[2].score).toBe(120)
  })

  it('大小写不敏感：Auth 与 auth 查询结果一致', () => {
    const upper = makeSnippet({ title: 'Auth', updatedAt: BASE_TIME })
    const lower = makeSnippet({ title: 'auth', updatedAt: BASE_TIME + 1000 })

    const upperQuery = searchSnippets([upper, lower], 'Auth')
    const lowerQuery = searchSnippets([upper, lower], 'auth')

    expect(upperQuery.map((r) => r.snippet.id)).toEqual(
      lowerQuery.map((r) => r.snippet.id)
    )
    expect(upperQuery.map((r) => r.score)).toEqual(lowerQuery.map((r) => r.score))
    expect(upperQuery.map((r) => r.score)).toEqual([300, 300])
  })

  it('同分时按 updatedAt 降序', () => {
    const older = makeSnippet({ title: 'auth', updatedAt: BASE_TIME })
    const newer = makeSnippet({ title: 'auth', updatedAt: BASE_TIME + 1000 })

    const results = searchSnippets([older, newer], 'auth')

    expect(results.map((r) => r.snippet.id)).toEqual([newer.id, older.id])
    expect(results[0].score).toBe(results[1].score)
  })

  it('空 tags / 未填 description 的片段可正常参与搜索', () => {
    const bare = makeSnippet({ title: 'auth', tags: [], description: undefined })

    const results = searchSnippets([bare], 'auth')

    expect(results).toHaveLength(1)
    expect(results[0].snippet.id).toBe(bare.id)
    expect(results[0].score).toBe(300)
  })

  it('仅 tags 为空、正文命中的片段不会被丢弃', () => {
    const bare = makeSnippet({
      title: '片段标题',
      tags: [],
      content: 'auth',
      updatedAt: BASE_TIME
    })

    const results = searchSnippets([bare], 'auth')

    expect(results).toHaveLength(1)
    expect(results[0].score).toBe(50)
  })

  it('输入片段数组不被改动（返回结果持有原对象引用）', () => {
    const older = makeSnippet({ title: 'auth', updatedAt: BASE_TIME })
    const original = [older]

    searchSnippets(original, '')

    expect(original).toHaveLength(1)
    expect(original[0]).toBe(older)
  })

  it('空查询时置顶优先于 updatedAt', () => {
    // 置顶片段的 updatedAt 反而最旧：证明置顶确实压过了时间新鲜度
    const pinnedOld = makeSnippet({
      title: '置顶但旧',
      updatedAt: BASE_TIME,
      pinned: true
    })
    const freshUnpinned = makeSnippet({
      title: '未置顶但新',
      updatedAt: BASE_TIME + 1000
    })

    const results = searchSnippets([freshUnpinned, pinnedOld], '')

    expect(results.map((r) => r.snippet.id)).toEqual([
      pinnedOld.id,
      freshUnpinned.id
    ])
    expect(results.every((r) => r.score === 0)).toBe(true)
  })

  it('有查询时有命中的置顶片段排在同分非置顶片段之前', () => {
    // 两条内容完全同构，得分必然相同；只靠 pinned 区分先后
    const plain = makeSnippet({ title: 'auth', updatedAt: BASE_TIME + 1000 })
    const pinned = makeSnippet({
      title: 'auth',
      updatedAt: BASE_TIME,
      pinned: true
    })

    const results = searchSnippets([plain, pinned], 'auth')

    expect(results.map((r) => r.snippet.id)).toEqual([pinned.id, plain.id])
    expect(results[0].score).toBe(results[1].score)
    expect(results[0].score).toBe(300)
  })

  it('置顶不改变得分：同内容置顶与非置顶得分相同', () => {
    const plain = makeSnippet({
      title: 'auth',
      tags: ['auth'],
      description: 'auth',
      content: 'auth',
      updatedAt: BASE_TIME
    })
    const pinned = makeSnippet({
      title: 'auth',
      tags: ['auth'],
      description: 'auth',
      content: 'auth',
      updatedAt: BASE_TIME,
      pinned: true
    })

    const plainResult = searchSnippets([plain], 'auth')[0]
    const pinnedResult = searchSnippets([pinned], 'auth')[0]

    // 分数只由匹配质量（字段权重 × 分级）决定，pinned 不参与打分
    expect(pinnedResult.score).toBe(plainResult.score)
    // title 300 + tags 200 + description 100 + content 50
    expect(pinnedResult.score).toBe(650)
  })
})
