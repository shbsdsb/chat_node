import { app } from 'electron'
import { join } from 'path'

export function getDataDir(): string {
  // 数据目录放在应用目录内的 user_data,便于查看与迁移(不写 C 盘 AppData)
  return join(app.getAppPath(), 'user_data')
}
