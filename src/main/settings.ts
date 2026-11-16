import { app } from 'electron'
import { promises as fs } from 'fs'
import { join } from 'path'
import { writeJsonAtomic } from './atomic-write'
import type { Settings } from '../shared/types'

/**
 * 应用设置存储 —— 独立于片段数据的 settings.json
 *
 * 设计思路：与 snippets.json 分离，便于单独读写与后续扩展（如主题、
 * 多快捷键等）。读取时把磁盘内容与 DEFAULTS 浅合并，用户未配置的字段回退默认值；
 * 与 store 不同：store 只有在「文件不存在」时才用空库兜底，不做字段级默认值合并。
 * 落盘复用 atomic-write 的原子写，写成功后才更新内存缓存。
 */

/** 设置文件路径 */
function settingsFile(): string {
  return join(app.getPath('userData'), 'settings.json')
}

/** 默认设置：全局快捷键 Ctrl+Shift+Space
 *  选择依据：避开 Alt+Space（Windows 系统窗口菜单）与 Ctrl+Space（输入法切换）冲突。
 *  keepOpenAfterCopy 默认 false：保持「回车复制即关窗」的原交互，由用户在设置面板显式开启。 */
const DEFAULTS: Settings = {
  searchShortcut: 'Ctrl+Shift+Space',
  keepOpenAfterCopy: false
}

let cache: Settings | null = null

/**
 * 磁盘上的设置是用户可手改的：这里把每个字段收敛到合法取值，
 * 避免坏值进入运行时 —— 布尔字段被写成字符串 "false" 在 if 判断里是「真」，
 * 非字符串的 searchShortcut 则会让 globalShortcut.register 直接抛错。
 */
function normalizeSettings(settings: Settings): Settings {
  return {
    searchShortcut:
      typeof settings.searchShortcut === 'string' && settings.searchShortcut.trim()
        ? settings.searchShortcut.trim()
        : DEFAULTS.searchShortcut,
    keepOpenAfterCopy: settings.keepOpenAfterCopy === true
  }
}

/**
 * 读取设置，与默认值合并（用户未配置的字段回退到默认）。
 * 思路：文件不存在（首次启动）静默回落默认值；真正读坏时才记一条 error，
 * 让「设置被写坏了」这件事在日志里可见，而不是悄悄变成默认值。
 */
export async function getSettings(): Promise<Settings> {
  if (cache) return { ...cache }
  let merged: Settings
  try {
    const raw = await fs.readFile(settingsFile(), 'utf-8')
    merged = { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.error('[settings] settings.json 读取失败，本次回落默认设置：', err)
    }
    merged = { ...DEFAULTS }
  }
  cache = normalizeSettings(merged)
  return { ...cache }
}

/** 更新设置：合并补丁，落盘成功后才写入缓存，并返回最新设置 */
export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = await getSettings()
  // 补丁同样过一遍归一：调用方（含未来的 UI）可能传入 trim 前的值或 undefined
  const next: Settings = normalizeSettings({ ...current, ...patch })
  // 先落盘再过内存：写失败时缓存保持旧值且错误外抛，
  // 避免「界面显示已保存、磁盘仍是旧值」的假一致
  await writeJsonAtomic(settingsFile(), next)
  cache = next
  return { ...next }
}
