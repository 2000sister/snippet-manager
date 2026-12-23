import hljs from 'highlight.js/lib/common'

/** HTML 转义，防止代码内容被当作 HTML 解析 */
function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/**
 * 生成语法高亮 HTML —— 预览（只读）与编辑器（叠层高亮）共用同一份口径。
 * 语言未注册或高亮异常时回退为转义纯文本，避免抛错导致整块代码不显示。
 */
export function highlightCode(code: string, language: string): string {
  if (language && hljs.getLanguage(language)) {
    try {
      return hljs.highlight(code, { language }).value
    } catch {
      // 高亮异常：回退纯文本
    }
  }
  return escapeHtml(code)
}
