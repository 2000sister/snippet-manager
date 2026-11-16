import { app } from 'electron'
import { join } from 'path'

/**
 * 解析随包资源路径。
 *
 * 为什么分两支：
 * - 打包态由 electron-builder 的 extraResources 复制到 process.resourcesPath；
 * - 开发态主进程产物在 out/main，需上溯两级回到项目根的 resources。
 * 抽到一处避免 windows 与 tray 各写一份、改目录结构时漏改。
 */
export function resolveResource(name: string): string {
  return app.isPackaged
    ? join(process.resourcesPath, name)
    : join(__dirname, '../../resources', name)
}
