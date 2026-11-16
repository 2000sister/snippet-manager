import { ipcMain, clipboard, dialog, BrowserWindow } from 'electron'
import type { OpenDialogOptions, SaveDialogOptions, WebContents } from 'electron'
import { promises as fs } from 'fs'
import {
  consumeDroppedOnLoad,
  createSnippet,
  importSnippets,
  listSnippets,
  recordSnippetCopy,
  removeSnippet,
  restoreSnippet,
  updateSnippet
} from './store'
import { getSettings, updateSettings } from './settings'
import { tryRegisterShortcut } from './shortcut'
import { refreshTrayMenu } from './tray'
import { hideSearchWindow, showManagerWindow } from './windows'
import {
  assertSnippetInput,
  assertSnippetPatch,
  normalizeImportedSnippet
} from './validate'
import type {
  Settings,
  Snippet,
  SnippetInput,
  SnippetPatch,
  StoreData
} from '../shared/types'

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

  /**
   * 启动诊断：报告本次读盘被跳过的坏记录数（一次性消费，主进程侧随即清零）。
   * 打包态用户没有 DevTools，console.warn 等于静默，必须有一条能进到 UI 的通道。
   */
  ipcMain.handle('snippet:diagnostics', () => ({
    droppedOnLoad: consumeDroppedOnLoad()
  }))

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

  ipcMain.handle('snippet:restore', async (e, snippet: Snippet) => {
    if (typeof snippet !== 'object' || snippet === null) {
      throw new Error('片段数据格式非法')
    }
    // 用导入侧的归一逻辑兜底，避免渲染层传入坏对象
    const safe = normalizeImportedSnippet(snippet)
    if (!safe) throw new Error('片段数据不完整，无法恢复')
    await restoreSnippet(safe)
    broadcastSnippetsChanged(e.sender)
  })

  /**
   * 记录一次复制统计（置顶/使用频次相关）。
   * 与 update 分开的原因：它不改内容、不刷 updatedAt，只是累加 copyCount，
   * 若走 update 通道会把置顶与内容字段也暴露在补丁里，语义混淆。
   */
  ipcMain.handle('snippet:recordCopy', async (e, id: string) => {
    if (typeof id !== 'string' || !id) throw new Error('片段 id 非法')
    await recordSnippetCopy(id)
    broadcastSnippetsChanged(e.sender)
  })

  // —— 导入 / 导出（借助系统文件对话框，不引入额外依赖）——
  ipcMain.handle('snippet:export', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    // 导出文件默认名带日期，多次导出不互相覆盖
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '')
    const opts: SaveDialogOptions = {
      title: '导出片段',
      defaultPath: `snippets-${stamp}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }]
    }
    // 有父窗口时用模态对话框，避免对话框跑到窗口后面被当成应用卡死
    const result = win
      ? await dialog.showSaveDialog(win, opts)
      : await dialog.showSaveDialog(opts)
    if (result.canceled || !result.filePath) return { canceled: true }
    const data: StoreData = { version: 1, snippets: await listSnippets() }
    // 写失败原样抛出：渲染层 flashError 会把路径/权限问题展示给用户
    await fs.writeFile(result.filePath, JSON.stringify(data, null, 2), 'utf-8')
    return { canceled: false, path: result.filePath }
  })

  ipcMain.handle('snippet:import', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const opts: OpenDialogOptions = {
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }]
    }
    const result = win
      ? await dialog.showOpenDialog(win, opts)
      : await dialog.showOpenDialog(opts)
    if (result.canceled || !result.filePaths[0]) {
      return { imported: 0, skipped: 0 }
    }
    const raw = await fs.readFile(result.filePaths[0], 'utf-8')
    const parsed = JSON.parse(raw) as Partial<StoreData>
    if (!parsed || !Array.isArray(parsed.snippets)) {
      throw new Error('文件格式不正确：缺少 snippets 数组')
    }
    const items: Snippet[] = []
    let invalid = 0
    for (const entry of parsed.snippets as unknown[]) {
      const safe = normalizeImportedSnippet(entry)
      if (safe) items.push(safe)
      else invalid += 1
    }
    const outcome = await importSnippets(items)
    // 整包全无效时不能返回 {0,0}：渲染层会把「没有任何新增也没有跳过」当成用户取消而静默结束，
    // 用户拿着一个坏文件反复导入却看不到任何反馈。空数组（合法的空导出）不在此列。
    if (parsed.snippets.length > 0 && items.length === 0) {
      throw new Error('文件中没有可导入的片段（记录缺少 id 或标题）')
    }
    broadcastSnippetsChanged(e.sender)
    if (invalid > 0) {
      console.warn(`[import] 跳过 ${invalid} 条无法识别的记录`)
    }
    return outcome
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
    // 「复制后保留窗口」是布尔开关：类型不合法直接拒绝，不能落到普通更新分支，
    // 否则坏值（如字符串 "false"）会被原样落盘，重启后行为与面板勾选不一致。
    if (
      'keepOpenAfterCopy' in patch &&
      typeof patch.keepOpenAfterCopy !== 'boolean'
    ) {
      throw new Error('“复制后保留窗口”必须是布尔值')
    }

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

    // 不含 searchShortcut 的普通设置更新（含单独切换 keepOpenAfterCopy）
    return await updateSettings(patch)
  })
}
