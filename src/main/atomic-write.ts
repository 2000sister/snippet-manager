import { promises as fs } from 'fs'
import { dirname } from 'path'
import { randomUUID } from 'crypto'

/**
 * 原子写 JSON 文件 —— 「临时文件 + rename」落盘实现，供 store / settings 共用
 *
 * 为什么单独抽出来：
 * - 原先 store 与 settings 各自写了一遍落盘逻辑，其中临时文件名固定为「目标文件 + .tmp」：
 *   两次并发写会命中同一个 tmp 文件，后写的 rename 可能把「交叉写入的半截内容」搬成正式文件。
 * - 这里让 tmp 名带上 randomUUID，每次写都拿到独立临时文件，天然免疫并发覆盖；
 *   rename 在同一文件系统上是原子操作，成功后目标文件必然是完整内容。
 * - 任何一步失败都清掉 tmp 残留（清理失败不掩盖原始错误），避免 userData 目录堆积垃圾文件。
 */
export async function writeJsonAtomic(file: string, data: unknown): Promise<void> {
  const tmp = `${file}.${randomUUID()}.tmp`
  try {
    // 目标目录通常已存在，但 settings.json 等路径首次写入时不保证，先建出来再写
    await fs.mkdir(dirname(file), { recursive: true })
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf-8')
    await fs.rename(tmp, file)
  } catch (err) {
    // rename 成功时 tmp 已不存在，此处只清理「写了一半」的残留；
    // 清理本身失败不应掩盖真正的写入错误，故吞掉清理异常、原样抛出 err
    await fs.rm(tmp, { force: true }).catch(() => {})
    throw err
  }
}
