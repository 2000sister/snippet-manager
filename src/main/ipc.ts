import { ipcMain, clipboard, BrowserWindow } from 'electron'
import type { WebContents } from 'electron'
import {
  createSnippet,
  listSnippets,
  removeSnippet,
  updateSnippet
} from './store'
import { getSettings, updateSettings } from './settings'
import { registerSearchShortcut } from './shortcut'
import { hideSearchWindow, showManagerWindow } from './windows'
import type { Settings, SnippetInput, SnippetPatch } from '../shared/types'

/**
 * IPC 通道注册 —— 主进程对渲染层暴露能力的唯一入口
 *
 * 设计思路：
 * - 查询/变更类用 ipcMain.handle（支持 Promise 返回值，配合 invoke）。
 * - 窗口控制类用 ipcMain.on（单向通知，配合 send，无需返回值）。
 * - 渲染层经 preload 的 contextBridge 受控调用，无法直接访问这些通道。
 * - 数据变更后广播 'snippets:changed'，除发起窗口外的其它窗口监听并重新加载，
 *   解决双窗口（搜索窗 / 管理窗）内存副本不同步的问题。
 */

/**
 * 数据变更后广播给除发起者外的所有窗口，触发其重新加载以保持同步。
 * 发起窗口已由渲染层 store 做本地乐观更新，再回推会多一次全量 IPC + 重排。
 */
function broadcastSnippetsChanged(sender: WebContents): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed()) continue
    // 窗口可能在关闭途中有 webContents 已销毁，此时跳过发起者判定也无意义
    if (win.webContents.isDestroyed()) continue
    if (win.webContents.id === sender.id) continue
    win.webContents.send('snippets:changed')
  }
}

export function registerIpc(): void {
  // —— 片段 CRUD ——
  ipcMain.handle('snippet:list', () => listSnippets())

  ipcMain.handle('snippet:create', async (e, input: SnippetInput) => {
    const s = await createSnippet(input)
    broadcastSnippetsChanged(e.sender)
    return s
  })

  ipcMain.handle('snippet:update', async (e, id: string, patch: SnippetPatch) => {
    const s = await updateSnippet(id, patch)
    broadcastSnippetsChanged(e.sender)
    return s
  })

  ipcMain.handle('snippet:remove', async (e, id: string) => {
    await removeSnippet(id)
    broadcastSnippetsChanged(e.sender)
  })

  // —— 剪贴板 ——
  ipcMain.handle('clipboard:copy', (_e, text: string) => {
    clipboard.writeText(text)
  })

  // —— 窗口控制（单向通知）——
  ipcMain.on('window:hideSearch', () => hideSearchWindow())
  ipcMain.on('window:showManager', () => showManagerWindow())

  // —— 设置 ——
  ipcMain.handle('settings:get', () => getSettings())
  ipcMain.handle('settings:update', async (_e, patch: Partial<Settings>) => {
    const next = await updateSettings(patch)
    // 快捷键改了必须重新绑定全局键：registerSearchShortcut 先注销旧键再注册新键，
    // 否则旧快捷键会一直生效、新快捷键不生效，表现为设置“保存了但没用”
    if ('searchShortcut' in patch) await registerSearchShortcut()
    return next
  })
}
