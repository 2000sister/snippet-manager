import { app, BrowserWindow } from 'electron'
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
  app.on('second-instance', () => showManagerWindow())

  app.whenReady().then(async () => {
    await initStore()
    registerIpc()
    await registerSearchShortcut()
    createTray()
    ensureWindows() // 预创建（隐藏态），加快首次唤起

    // === 临时：截图搜索窗验证 footer 可见，验证后移除 ===
    const wins = BrowserWindow.getAllWindows()
    await Promise.all(
      wins.map(
        (w) =>
          new Promise<void>((resolve) => {
            if (w.webContents.isLoading()) {
              w.webContents.once('did-finish-load', () => resolve())
            } else {
              resolve()
            }
          })
      )
    )
    const sch = wins.find((w) => w.webContents.getURL().includes('search'))
    if (sch) {
      sch.show()
      await new Promise((r) => setTimeout(r, 1500))
      const img = await sch.webContents.capturePage()
      require('fs').writeFileSync('search-shot.png', img.toPNG())
      console.log('[SHOT_SAVED]')
      sch.hide()
    } else {
      console.log('[NO_SEARCH_WIN]', wins.map((w) => w.webContents.getURL()))
    }
    app.quit()
  })

  // 退出前注销全局快捷键
  app.on('will-quit', () => unregisterAll())

  // 托盘常驻：注册空监听以抑制"所有窗口关闭即退出"的默认行为。
  // 真正退出由托盘菜单触发（设置 isQuitting 后 app.quit）。
  app.on('window-all-closed', () => {
    /* no-op: 不退出 */
  })
}
