import { app } from 'electron'
import { initStore } from './store'
import { registerIpc } from './ipc'
import { registerSearchShortcut, unregisterAll } from './shortcut'
import { createTray } from './tray'
import { ensureWindows, showManagerWindow } from './windows'

/**
 * 主进程入口
 *
 * 启动顺序：单实例锁 → app ready → 初始化存储 → 注册 IPC →
 * 注册全局快捷键 → 创建托盘 → 预创建窗口。
 *
 * 生命周期要点：
 * - 单实例锁：避免多开，二次启动时唤起已有实例的管理窗。
 * - 托盘常驻：关闭窗口不退出应用（window-all-closed 阻止默认退出）。
 * - 退出时注销全局快捷键，释放系统级绑定。
 */

// 单实例锁：若已有实例运行，则当前进程直接退出
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  // 二次启动时，唤起已有实例的管理窗
  app.on('second-instance', () => {
    // 二次启动可能落在「已拿到锁、尚未 ready」的窗口期，
    // 此时建窗会因 app 未 ready 抛错，必须等 ready 之后再唤起管理窗
    if (app.isReady()) {
      showManagerWindow()
    } else {
      app.whenReady().then(showManagerWindow)
    }
  })

  app.whenReady().then(async () => {
    await initStore()
    registerIpc()
    await registerSearchShortcut()
    createTray()
    ensureWindows() // 预创建（隐藏态），加快首次唤起
  })

  // 退出前注销全局快捷键
  app.on('will-quit', () => unregisterAll())

  // 托盘常驻：注册空监听以抑制"所有窗口关闭即退出"的默认行为。
  // 真正退出由托盘菜单触发（设置 isQuitting 后 app.quit）。
  app.on('window-all-closed', () => {
    /* no-op: 不退出 */
  })
}
