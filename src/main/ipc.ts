import { ipcMain, clipboard, BrowserWindow } from 'electron'
import {
  createSnippet,
  listSnippets,
  removeSnippet,
  updateSnippet
} from './store'
import { getSettings, updateSettings } from './settings'
import { hideSearchWindow, showManagerWindow } from './windows'
import type { Settings, SnippetInput, SnippetPatch } from '../shared/types'

/**
 * IPC 通道注册 —— 主进程对渲染层暴露能力的唯一入口
 *
 * 设计思路：
 * - 查询/变更类用 ipcMain.handle（支持 Promise 返回值，配合 invoke）。
 * - 窗口控制类用 ipcMain.on（单向通知，配合 send，无需返回值）。
 * - 渲染层经 preload 的 contextBridge 受控调用，无法直接访问这些通道。
 * - 数据变更后广播 'snippets:changed'，所有窗口监听并重新加载，
 *   解决双窗口（搜索窗 / 管理窗）内存副本不同步的问题。
 */

/** 数据变更后广播给所有窗口，触发各窗口重新加载以保持同步 */
function broadcastSnippetsChanged(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('snippets:changed')
  }
}

export function registerIpc(): void {
  // —— 片段 CRUD ——
  ipcMain.handle('snippet:list', () => listSnippets())

  ipcMain.handle('snippet:create', async (_e, input: SnippetInput) => {
    const s = await createSnippet(input)
    broadcastSnippetsChanged()
    return s
  })

  ipcMain.handle('snippet:update', async (_e, id: string, patch: SnippetPatch) => {
    const s = await updateSnippet(id, patch)
    broadcastSnippetsChanged()
    return s
  })

  ipcMain.handle('snippet:remove', async (_e, id: string) => {
    await removeSnippet(id)
    broadcastSnippetsChanged()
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
  ipcMain.handle('settings:update', (_e, patch: Partial<Settings>) =>
    updateSettings(patch)
  )
}
