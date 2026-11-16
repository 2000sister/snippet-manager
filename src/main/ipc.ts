import { ipcMain, clipboard, BrowserWindow } from 'electron'
import type { WebContents } from 'electron'
import {
  createSnippet,
  listSnippets,
  removeSnippet,
  updateSnippet
} from './store'
import { getSettings, updateSettings } from './settings'
import { tryRegisterShortcut } from './shortcut'
import { refreshTrayMenu } from './tray'
import { hideSearchWindow, showManagerWindow } from './windows'
import { assertSnippetInput, assertSnippetPatch } from './validate'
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
    // 渲染层传来的只是「声称的类型」，运行时必须自己校验一遍
    assertSnippetInput(input)
    const s = await createSnippet(input)
    broadcastSnippetsChanged(e.sender)
    return s
  })

  ipcMain.handle('snippet:update', async (e, id: string, patch: SnippetPatch) => {
    // id 非法时不必走 store，直接拒绝，避免落进「找不到片段」的模糊错误
    if (typeof id !== 'string' || !id) throw new Error('片段 id 非法')
    assertSnippetPatch(patch)
    const s = await updateSnippet(id, patch)
    broadcastSnippetsChanged(e.sender)
    return s
  })

  ipcMain.handle('snippet:remove', async (e, id: string) => {
    if (typeof id !== 'string' || !id) throw new Error('片段 id 非法')
    const result = await removeSnippet(id)
    broadcastSnippetsChanged(e.sender)
    return result
  })

  // —— 剪贴板 ——
  ipcMain.handle('clipboard:copy', (_e, text: string) => {
    // 不做长度限制：复制长文本是合法场景，只挡住非字符串（会静默写成 "undefined"）
    if (typeof text !== 'string') throw new Error('剪贴板内容必须是字符串')
    clipboard.writeText(text)
  })

  // —— 窗口控制（单向通知）——
  ipcMain.on('window:hideSearch', () => hideSearchWindow())
  ipcMain.on('window:showManager', () => showManagerWindow())

  // —— 设置 ——
  ipcMain.handle('settings:get', () => getSettings())

  ipcMain.handle('settings:update', async (_e, patch: Partial<Settings>) => {
    // 字段存在但值不是字符串（如显式 undefined）必须在这里拒绝：
    // 否则会落到下面的普通更新分支，把 undefined 合并进 settings.json，
    // 而 JSON 序列化会直接丢弃该键，重启后快捷键静默回落默认值（D11）。
    if ('searchShortcut' in patch && typeof patch.searchShortcut !== 'string') {
      throw new Error('快捷键必须是字符串')
    }

    // 快捷键单独走「先绑后写」：绑不上就绝不落盘，settings.json 保持旧值。
    if (typeof patch.searchShortcut === 'string') {
      const accelerator = patch.searchShortcut.trim()
      if (!accelerator) throw new Error('快捷键不能为空')
      if (!tryRegisterShortcut(accelerator)) {
        throw new Error(`快捷键注册失败（可能被其他应用占用）: ${accelerator}`)
      }
      // 绑定已成功，此时落盘；写失败则抛回渲染层，托盘菜单保持旧文案
      const next = await updateSettings({ ...patch, searchShortcut: accelerator })
      await refreshTrayMenu()
      return next
    }

    // 不含 searchShortcut 的普通设置更新
    return await updateSettings(patch)
  })
}
