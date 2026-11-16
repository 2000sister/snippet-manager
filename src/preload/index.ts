import { contextBridge, ipcRenderer } from 'electron'
import type { IpcRendererEvent } from 'electron'
import type { Api, EventChannel } from '../shared/types'

/**
 * 预加载脚本：通过 contextBridge 向渲染层暴露受控 API
 *
 * 安全要点：
 * - contextIsolation 开启，渲染层无法直接访问 Node 或 ipcRenderer。
 * - 仅暴露白名单方法，所有原生能力调用都经主进程 IPC 完成。
 * - on() 返回取消订阅函数，避免渲染层遗忘解绑造成内存泄漏。
 */

/**
 * 主进程事件白名单。
 * TypeScript 的 EventChannel 只在编译期约束，JS 运行时（或被注入的脚本）
 * 仍可传入任意字符串，因此这里再做一次运行时校验（纵深防御）。
 * 未命中时抛错而非静默忽略：静默会让渲染层误以为已订阅成功，
 * 后续事件丢失时极难定位。
 */
const ALLOWED_EVENTS: EventChannel[] = ['search:shown', 'snippets:changed']

const api: Api = {
  snippet: {
    list: () => ipcRenderer.invoke('snippet:list'),
    create: (input) => ipcRenderer.invoke('snippet:create', input),
    update: (id, patch) => ipcRenderer.invoke('snippet:update', id, patch),
    remove: (id) => ipcRenderer.invoke('snippet:remove', id),
    restore: (snippet) => ipcRenderer.invoke('snippet:restore', snippet),
    recordCopy: (id) => ipcRenderer.invoke('snippet:recordCopy', id),
    exportAll: () => ipcRenderer.invoke('snippet:export'),
    importAll: () => ipcRenderer.invoke('snippet:import'),
    // 启动诊断：一次性读取「读盘时被跳过的坏记录数」，主进程侧随即清零
    diagnostics: () => ipcRenderer.invoke('snippet:diagnostics')
  },
  clipboard: {
    copy: (text) => ipcRenderer.invoke('clipboard:copy', text)
  },
  window: {
    // 单向通知，无需返回值，用 send
    hideSearch: () => ipcRenderer.send('window:hideSearch'),
    showManager: () => ipcRenderer.send('window:showManager')
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    update: (patch) => ipcRenderer.invoke('settings:update', patch)
  },
  on: (channel, cb) => {
    if (!ALLOWED_EVENTS.includes(channel)) {
      throw new Error(`[preload] 不允许订阅的事件通道: ${channel}`)
    }
    // 转发主进程事件，剥离 IpcRendererEvent 等内部参数
    const handler = (_e: IpcRendererEvent, ...args: unknown[]): void =>
      cb(...args)
    ipcRenderer.on(channel, handler)
    return () => ipcRenderer.removeListener(channel, handler)
  }
}

contextBridge.exposeInMainWorld('api', api)
