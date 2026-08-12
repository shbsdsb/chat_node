import { promises as fs } from 'fs'
import { join } from 'path'

export type LogLevel = 'INFO' | 'WARN' | 'ERROR'

let logsDir: string | null = null
let initialized = false
let dirReady = false
let queue: Promise<void> = Promise.resolve()

/**
 * 初始化日志:日志写入 dataDir/logs/main.log,并输出到终端。
 * 仅在初始化后生效——测试环境不调用 initLogger 则 log() 完全静默,
 * 保证测试输出纯净、不影响业务逻辑。
 */
export function initLogger(dataDir: string): void {
  logsDir = join(dataDir, 'logs')
  initialized = true
  dirReady = false
}

function timestamp(): string {
  const d = new Date()
  const pad = (n: number, width = 2) => String(n).padStart(width, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`
}

function format(level: LogLevel, scope: string, message: string): string {
  return `[${timestamp()}] [${level}] [${scope}] ${message}`
}

// 串行追加写盘,避免并发 appendFile 交错;写失败静默,不影响业务
function enqueue(line: string): void {
  const dir = logsDir
  if (!dir || !initialized) return
  queue = queue
    .then(async () => {
      if (!dirReady) {
        await fs.mkdir(dir, { recursive: true })
        dirReady = true
      }
      await fs.appendFile(join(dir, 'main.log'), line + '\n', 'utf-8')
    })
    .catch(() => {})
}

export function log(level: LogLevel, scope: string, message: string): void {
  if (!initialized) return
  const line = format(level, scope, message)
  console.log(line)
  enqueue(line)
}
