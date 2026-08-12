import { promises as fs } from 'fs'
import { join } from 'path'

export type HttpMethod = 'GET' | 'POST'
export type Endpoint = '前端' | '后端' | '外部'

let logsDir: string | null = null
let initialized = false
let dirReady = false
let queue: Promise<void> = Promise.resolve()

/**
 * 初始化日志:日志写入 dataDir/logs/main.log,并输出到终端。
 * 仅在初始化后生效——测试环境不调用 initLogger 则 log() 完全静默,
 * 保证测试输出纯净、不影响业务逻辑。
 *
 * 日志格式(见 命令.md):[时间戳] [等级] [HTTP方法] [来源] -> [目标] [详情]
 * - 时间戳:YY-MM-DD-HH:mm:ss
 * - 等级:统一 info(本地小项目开发阶段)
 * - HTTP 方法:GET / POST,统一占 4 字符宽度对齐
 * - 来源/目标:前端 / 后端 / 外部
 */
export function initLogger(dataDir: string): void {
  logsDir = join(dataDir, 'logs')
  initialized = true
  dirReady = false
}

function timestamp(): string {
  const d = new Date()
  const pad = (n: number, width = 2) => String(n).padStart(width, '0')
  return `${pad(d.getFullYear() % 100)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

function format(method: HttpMethod, source: Endpoint, target: Endpoint, message: string): string {
  return `[${timestamp()}] [info] [${method.padEnd(4)}] [${source}] -> [${target}] ${message}`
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

export function log(method: HttpMethod, source: Endpoint, target: Endpoint, message: string): void {
  if (!initialized) return
  const line = format(method, source, target, message)
  console.log(line)
  enqueue(line)
}
