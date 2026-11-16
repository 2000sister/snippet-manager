import { globalShortcut } from 'electron'
import { getSettings } from './settings'
import { toggleSearchWindow } from './windows'

/**
 * 全局快捷键管理
 *
 * 设计思路：仅注册一个全局快捷键用于唤起搜索窗。
 *
 * 「先绑后换」策略（修 D3）：注册新键成功之前绝不注销旧键。
 * 否则一旦新键被其它应用占用，用户会同时失去旧键与新键 ——
 * 表现为「改完快捷键，谁都唤不出搜索窗」。
 * 失败时保持当前绑定不动，由调用方（IPC）把错误抛回渲染层展示。
 */

/** 当前已生效的快捷键；未成功注册时为 null */
let current: string | null = null

/**
 * 尝试绑定指定快捷键。
 *
 * - 成功：注销旧键（若存在且与新键不同）、更新 current，返回 true。
 * - 失败：不注销旧键、不修改 current，返回 false —— 失败时用户仍保留原快捷键。
 *
 * 幂等短路：同一个已注册键重复调用直接返回 true，避免先 unregister 再 register
 * 造成的短暂窗口期内快捷键失效、以及不必要的系统级绑定抖动。
 */
export function tryRegisterShortcut(accelerator: string): boolean {
  if (current === accelerator && globalShortcut.isRegistered(accelerator)) {
    return true
  }

  // catch 分支必然 return，故此处只声明类型，由 try 内赋值完成确定赋值
  let ok: boolean
  try {
    // register 对非法 Accelerator 可能抛 TypeError（而非返回 false），必须兜住
    ok = globalShortcut.register(accelerator, () => toggleSearchWindow())
  } catch (err) {
    console.warn(`[shortcut] 快捷键格式非法，未注册: ${accelerator}`, err)
    return false
  }

  if (!ok) {
    console.warn(
      `[shortcut] 注册失败，快捷键可能被其他应用占用: ${accelerator}`
    )
    return false
  }

  // 只有新键绑定成功后才释放旧键
  if (current && current !== accelerator) globalShortcut.unregister(current)
  current = accelerator
  return true
}

/**
 * 启动时用：读 settings 里的快捷键并注册。
 * 失败返回 false，仅告警（此时没有旧键可保留，应用仍可运行，
 * 用户可在设置面板里重新录制一个可用快捷键）。
 */
export async function registerSearchShortcut(): Promise<boolean> {
  const { searchShortcut } = await getSettings()
  return tryRegisterShortcut(searchShortcut)
}

/** 当前已生效的快捷键；未成功注册时为 null */
export function getCurrentShortcut(): string | null {
  return current
}

/** 应用退出前注销所有快捷键，释放系统级绑定 */
export function unregisterAll(): void {
  globalShortcut.unregisterAll()
  current = null
}
