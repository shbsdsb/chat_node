import { promises as fs } from 'fs'
import { join } from 'path'

export type LogLevel = 'debug' | 'info'
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE'
export type Endpoint = '前端' | '后端' | '外部' | '本地'

let logsDir: string | null = null
let initialized = false
let dirReady = false
let queue: Promise<void> = Promise.resolve()

/**
 * 初始化日志:日志写入 dataDir/logs/main.log,并输出到终端。
 * 仅在初始化后生效——测试环境不调用 initLogger 则 log() 完全静默,
 * 保证测试输出纯净、不影响业务逻辑。
 *
 * 日志格式(见 命令.md):[时间戳] [等级] [方法/状态码] [来源] -> [目标] [详情]
 * - 时间戳:YY-MM-DD-HH:mm:ss
 * - 等级:info(核心链路)/ debug(本地 IO 等低频辅助信息),统一 5 字符宽度对齐
 * - 方法/状态码字段:按方向区分——
 *   请求方向(前端→后端 / 后端→外部 / 后端→本地):HTTP 方法 GET/POST/PUT/DELETE
 *   响应方向(外部→后端 / 本地→后端 / 后端→前端):状态码 200/404/500 等
 *   统一占 6 字符宽度对齐(最长 DELETE)
 * - 来源/目标:前端 / 后端 / 外部 / 本地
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

// 等级字段统一 5 字符宽度(debug 最长);方法/状态码字段统一 6 字符宽度(DELETE 最长)
function format(level: LogLevel, methodOrStatus: string, source: Endpoint, target: Endpoint, message: string): string {
  return `[${timestamp()}] [${level.padEnd(5)}] [${methodOrStatus.padEnd(6)}] [${source}] -> [${target}] ${message}`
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

/**
 * 记录一条日志。
 * @param level info(核心链路)或 debug(本地 IO 等辅助信息)
 * @param methodOrStatus 请求方向的 HTTP 方法(GET/POST/PUT/DELETE)或响应方向的状态码(200/404/500...)
 * @param source 来源端点:前端 / 后端 / 外部 / 本地
 * @param target 目标端点:前端 / 后端 / 外部 / 本地
 * @param message 详情
 */
export function log(level: LogLevel, methodOrStatus: string, source: Endpoint, target: Endpoint, message: string): void {
  if (!initialized) return
  const line = format(level, methodOrStatus, source, target, message)
  console.log(line)
  enqueue(line)
}
