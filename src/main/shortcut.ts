import { globalShortcut } from 'electron'
import { getSettings } from './settings'
import { toggleSearchWindow } from './windows'

/**
 * 全局快捷键管理
 *
 * 设计思路：仅注册一个全局快捷键用于唤起搜索窗。
 * 注册前先注销旧键，保证全局唯一；注册失败（被其他应用占用）
 * 仅打印警告，不阻断应用启动。
 */

let current: string | null = null

/** 读取设置中的快捷键并（重新）注册 */
export async function registerSearchShortcut(): Promise<void> {
  const { searchShortcut } = await getSettings()
  // 先注销旧快捷键，确保全局唯一绑定
  if (current) globalShortcut.unregister(current)

  const ok = globalShortcut.register(searchShortcut, () =>
    toggleSearchWindow()
  )
  current = ok ? searchShortcut : null
  if (!ok) {
    console.warn(
      `[shortcut] 注册失败，快捷键可能被占用: ${searchShortcut}`
    )
  }
}

/** 应用退出前注销所有快捷键，释放系统级绑定 */
export function unregisterAll(): void {
  globalShortcut.unregisterAll()
  current = null
}
