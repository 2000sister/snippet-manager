import { app, Menu, nativeImage, Tray, type MenuItemConstructorOptions } from 'electron'
import { join } from 'path'
import { toggleSearchWindow, showManagerWindow } from './windows'
import { appState } from './app-state'

/**
 * 系统托盘
 *
 * 设计思路：托盘常驻，提供「搜索 / 管理 / 退出」入口；
 * 单击图标切换搜索窗，符合 launcher 类工具习惯。
 */

let tray: Tray | null = null

export function createTray(): void {
  // 托盘图标：从 resources/icon.png 读取并缩放至 16x16（Windows 托盘标准尺寸）。
  // 路径分开发/打包：开发态从项目根 resources 读取，打包态从 extraResources 目录读取。
  const iconPath = app.isPackaged
    ? join(process.resourcesPath, 'icon.png')
    : join(__dirname, '../../resources/icon.png')
  const icon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })

  tray = new Tray(icon)
  tray.setToolTip('Snippet Manager')

  const menu: MenuItemConstructorOptions[] = [
    { label: '搜索片段 (Ctrl+Shift+Space)', click: () => toggleSearchWindow() },
    { label: '打开管理窗', click: () => showManagerWindow() },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        // 标记真正退出，放行管理窗的 close 隐藏逻辑
        appState.isQuitting = true
        app.quit()
      }
    }
  ]
  tray.setContextMenu(Menu.buildFromTemplate(menu))

  // 单击托盘图标：切换搜索窗
  tray.on('click', () => toggleSearchWindow())
}
