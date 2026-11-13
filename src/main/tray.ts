import { app, Menu, nativeImage, Tray, type MenuItemConstructorOptions } from 'electron'
import { join } from 'path'
import { toggleSearchWindow, showManagerWindow } from './windows'
import { appState } from './app-state'
import { getSettings } from './settings'
import { getCurrentShortcut } from './shortcut'

/**
 * 系统托盘
 *
 * 设计思路：托盘常驻，提供「搜索 / 管理 / 退出」入口；
 * 单击图标切换搜索窗，符合 launcher 类工具习惯。
 *
 * 菜单里的快捷键文案取实际设置值（修 D18）：以前把默认快捷键写死在文案里，
 * 用户改过快捷键后托盘仍显示旧值，与实际生效的绑定不一致。
 */

let tray: Tray | null = null

/**
 * 按实际快捷键拼托盘菜单模板（不在此处 new Tray / setContextMenu）。
 *
 * active 是「真正绑定成功」的键：启动时若该键被别的应用占用，注册会失败，
 * 此时设置里的值与生效键不是一回事。文案必须显式区分，否则用户看到托盘写着
 * Ctrl+Shift+Space、按下去却没反应，只能怀疑应用坏了。
 */
function buildMenu(shortcut: string, active: string | null): MenuItemConstructorOptions[] {
  const effective = active === shortcut
  return [
    {
      label: effective
        ? `搜索片段 (${shortcut})`
        : `搜索片段 (${shortcut} · 未生效，请到「设置」重新录制)`,
      click: () => toggleSearchWindow()
    },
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
}

/**
 * 按最新设置重建托盘菜单。
 * 设置变更后由 IPC 调用；tray 尚未创建时静默返回（启动早期无托盘可刷）。
 */
export async function refreshTrayMenu(): Promise<void> {
  if (!tray) return
  const { searchShortcut } = await getSettings()
  tray.setContextMenu(
    Menu.buildFromTemplate(buildMenu(searchShortcut, getCurrentShortcut()))
  )
}

export function createTray(): void {
  // 托盘图标：从 resources/icon.png 读取并缩放至 16x16（Windows 托盘标准尺寸）。
  // 路径分开发/打包：开发态从项目根 resources 读取，打包态从 extraResources 目录读取。
  const iconPath = app.isPackaged
    ? join(process.resourcesPath, 'icon.png')
    : join(__dirname, '../../resources/icon.png')
  const icon = nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 })

  tray = new Tray(icon)
  tray.setToolTip('Snippet Manager')

  // 单击托盘图标：切换搜索窗
  tray.on('click', () => toggleSearchWindow())

  // 菜单内容依赖 settings（异步读文件），不阻塞启动流程；
  // 读失败只记日志，托盘图标本身已可用，菜单留待下次刷新。
  refreshTrayMenu().catch((err) => {
    console.error('[tray] 初始化托盘菜单失败：', err)
  })
}
