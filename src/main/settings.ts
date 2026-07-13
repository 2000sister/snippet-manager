import { app } from 'electron'
import { promises as fs } from 'fs'
import { join } from 'path'
import type { Settings } from '../shared/types'

/**
 * 应用设置存储 —— 独立于片段数据的 settings.json
 *
 * 设计思路：与 snippets.json 分离，便于单独读写与后续扩展（如主题、
 * 多快捷键等）。采用与 store 一致的「读时合并默认值」策略。
 */

/** 设置文件路径 */
function settingsFile(): string {
  return join(app.getPath('userData'), 'settings.json')
}

/** 默认设置：全局快捷键 Ctrl+Shift+Space
 *  选择依据：避开 Alt+Space（Windows 系统窗口菜单）与 Ctrl+Space（输入法切换）冲突。 */
const DEFAULTS: Settings = { searchShortcut: 'Ctrl+Shift+Space' }

let cache: Settings | null = null

/** 读取设置，与默认值合并（用户未配置的字段回退到默认） */
export async function getSettings(): Promise<Settings> {
  if (cache) return { ...cache }
  try {
    const raw = await fs.readFile(settingsFile(), 'utf-8')
    cache = { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) }
  } catch {
    cache = { ...DEFAULTS }
  }
  return { ...cache }
}

/** 更新设置：合并补丁后落盘，并返回最新设置 */
export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const current = await getSettings()
  cache = { ...current, ...patch }
  await fs.writeFile(settingsFile(), JSON.stringify(cache, null, 2), 'utf-8')
  return { ...cache }
}
