import { app, BrowserWindow } from 'electron'
import { join } from 'path'
import { appState } from './app-state'
import { resolveResource } from './paths'

/**
 * 窗口管理 —— 搜索窗（Spotlight 式）与管理窗（完整 CRUD）
 *
 * 设计思路：
 * - 双窗口模型：搜索窗轻量、无边框、失焦隐藏、可被全局快捷键瞬时唤起；
 *   管理窗常规窗口，承载增删改查，关闭即隐藏（托盘常驻）。
 * - 窗口预创建并隐藏，首次唤起无需重建，体验顺滑。
 * - 通过 hash 区分两个窗口加载的视图（#/search 与 #/manager），
 *   复用同一渲染入口。
 */

let searchWindow: BrowserWindow | null = null
let managerWindow: BrowserWindow | null = null

/** 是否开发环境（未打包） */
const isDev = !app.isPackaged

/**
 * 加固窗口：禁止页面发起导航、禁止新开窗口、禁止挂载 webview。
 * 意义：把文件拖进窗口时 Chromium 会默认导航到 file://，而窗口的 close 被
 * 「隐藏而非销毁」策略拦截，一旦导航成功用户只能重启应用才能恢复。
 * 本应用两个窗口都只应停留在自己那份渲染入口上，故默认拒绝所有导航。
 *
 * 唯一的例外是开发态的渲染入口自身：Vite 的 full-reload（改 index.html 或在
 * DevTools 按 Ctrl+R）走的是 location.reload()，会被 will-navigate 当作导航拦掉，
 * 表现为页面不再刷新、只能重启 npm run dev。故开发态放行与入口同源的 URL；
 * 重载后 URL 仍带 #search / #manager hash，故用前缀比对即可覆盖。
 * 生产态没有 ELECTRON_RENDERER_URL，devRendererUrl 为空，拦截逻辑保持原样。
 */
/**
 * 判断两个 URL 是否同源。
 * 为什么不用 startsWith：`http://localhost:5173` 作为前缀同样会匹配
 * `http://localhost:51730` 与 `http://localhost:5173.evil.com`，放行范围比预期大。
 * 非法 URL 一律返回 false —— 失败时倒向拦截，而不是倒向放行。
 */
function isSameOrigin(a: string, b: string): boolean {
  try {
    return new URL(a).origin === new URL(b).origin
  } catch {
    return false
  }
}

function hardenWebContents(win: BrowserWindow): void {
  const { webContents } = win
  // 只在开发态取入口 URL：打包版即使被人为注入该环境变量，也不应放宽导航限制
  const devRendererUrl = isDev ? process.env['ELECTRON_RENDERER_URL'] : undefined

  webContents.on('will-navigate', (e, url) => {
    if (devRendererUrl && isSameOrigin(url, devRendererUrl)) return
    e.preventDefault()
  })
  webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  webContents.on('will-attach-webview', (e) => e.preventDefault())
}

/**
 * 加载渲染入口，按 hash 路由到不同视图。
 * - 开发：从 electron-vite 注入的 ELECTRON_RENDERER_URL 加载（HMR）。
 * - 生产：从打包产物 out/renderer/index.html 加载。
 */
function loadRenderer(win: BrowserWindow, hash: string): void {
  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(`${process.env['ELECTRON_RENDERER_URL']}/#${hash}`)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'), { hash })
  }
}

/** 创建搜索窗：无边框、透明、失焦隐藏、置顶、不出现在任务栏 */
function createSearchWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 760,
    height: 500,
    frame: false,
    transparent: true,
    resizable: false,
    skipTaskbar: true,
    show: false,
    center: true,
    alwaysOnTop: true,
    backgroundColor: '#00000000',
    icon: resolveResource('icon.png'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  // 先加固再加载：防护必须在页面获得执行机会前就位
  hardenWebContents(win)
  loadRenderer(win, 'search')

  // 失焦自动隐藏（保留窗口实例，重开极快）
  win.on('blur', () => {
    if (win.isVisible()) win.hide()
  })
  // 拦截关闭（如 Alt+F4），改为隐藏，避免窗口被销毁
  win.on('close', (e) => {
    if (!appState.isQuitting) {
      e.preventDefault()
      win.hide()
    }
  })
  win.on('closed', () => {
    if (searchWindow === win) searchWindow = null
  })

  return win
}

/** 创建管理窗：常规窗口，关闭时隐藏而非销毁 */
function createManagerWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1000,
    height: 680,
    minWidth: 820,
    minHeight: 560,
    show: false,
    title: 'Snippet Manager',
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    icon: resolveResource('icon.png'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  // 先加固再加载：防护必须在页面获得执行机会前就位
  hardenWebContents(win)
  loadRenderer(win, 'manager')

  // 关闭即隐藏（托盘常驻应用），真正退出时由 appState.isQuitting 放行
  win.on('close', (e) => {
    if (!appState.isQuitting) {
      e.preventDefault()
      win.hide()
    }
  })
  win.on('closed', () => {
    if (managerWindow === win) managerWindow = null
  })

  return win
}

/** 确保两个窗口均已创建（隐藏态），用于启动时预热与唤起前兜底 */
export function ensureWindows(): void {
  if (!searchWindow || searchWindow.isDestroyed()) {
    searchWindow = createSearchWindow()
  }
  if (!managerWindow || managerWindow.isDestroyed()) {
    managerWindow = createManagerWindow()
  }
}

/**
 * 向搜索窗渲染层发送 'search:shown' 事件。
 * 思路：等待页面加载完成后再发送，避免渲染层尚未注册监听而错过事件。
 */
function notifySearchShown(win: BrowserWindow): void {
  if (win.webContents.isLoading()) {
    win.webContents.once('did-finish-load', () =>
      win.webContents.send('search:shown')
    )
  } else {
    win.webContents.send('search:shown')
  }
}

/**
 * 仅显示并聚焦搜索窗；已显示时不做任何响应（不清空输入、不重复通知渲染层）。
 * 供全局快捷键使用：面板已打开时再按快捷键应无副作用。
 */
export function showSearchWindow(): void {
  ensureWindows()
  const win = searchWindow!
  if (win.isVisible()) return
  win.show()
  win.focus()
  notifySearchShown(win)
}

/**
 * 切换搜索窗显隐（快捷键触发）。
 * 已显示且聚焦则隐藏，否则显示并聚焦、通知渲染层清空输入。
 */
export function toggleSearchWindow(): void {
  ensureWindows()
  const win = searchWindow!
  if (win.isVisible() && win.isFocused()) {
    win.hide()
  } else {
    win.show()
    win.focus()
    notifySearchShown(win)
  }
}

/** 隐藏搜索窗（回车复制后调用） */
export function hideSearchWindow(): void {
  searchWindow?.hide()
}

/** 显示并聚焦管理窗 */
export function showManagerWindow(): void {
  ensureWindows()
  const win = managerWindow!
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}
