import { SNIPPET_LANGUAGES, type SnippetLanguage } from '@shared/types'

/**
 * 语言的中文显示名：下拉选项用中文名，片段里仍存英文标识符（与主进程校验口径一致）。
 * 未收录的值原样返回，避免显示空白。
 */
const LANGUAGE_LABELS: Record<SnippetLanguage, string> = {
  plaintext: '纯文本',
  json: 'JSON',
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  yaml: 'YAML',
  xml: 'XML',
  html: 'HTML',
  css: 'CSS',
  scss: 'SCSS',
  bash: 'Bash',
  sql: 'SQL',
  python: 'Python',
  go: 'Go',
  markdown: 'Markdown'
}

export function languageLabel(language: string): string {
  return LANGUAGE_LABELS[language as SnippetLanguage] ?? language
}

/** 下拉选项：按 SNIPPET_LANGUAGES 顺序给出中文名 + 存储值 */
export const LANGUAGE_OPTIONS = SNIPPET_LANGUAGES.map((value) => ({
  value,
  label: languageLabel(value)
}))
