import { promises as fs } from 'fs'
import { join } from 'path'
import type { LogConfig, LogLevel } from '../../shared/types'

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE'
export type Endpoint = '前端' | '后端' | '外部' | '本地'

export const DEFAULT_LOG_CONFIG: LogConfig = {
  level: 'info',
  apiInfo: { accessDetails: true, prompt: true }
}

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3, fatal: 4 }

let logsDir: string | null = null
let initialized = false
let dirReady = false
let queue: Promise<void> = Promise.resolve()
let logConfig: LogConfig = { ...DEFAULT_LOG_CONFIG }

/**
 * 设置日志配置,与 DEFAULT_LOG_CONFIG 合并(含嵌套 apiInfo)。
 */
export function setLogConfig(config: LogConfig): void {
  logConfig = { ...DEFAULT_LOG_CONFIG, ...config, apiInfo: { ...DEFAULT_LOG_CONFIG.apiInfo, ...config.apiInfo } }
}

/** 读取当前日志配置(返回副本,避免外部修改内部状态)。 */
export function getLogConfig(): LogConfig {
  return { ...logConfig, apiInfo: { ...logConfig.apiInfo } }
}

/**
 * 初始化日志:日志写入 dataDir/logs/main.log,并输出到终端。
 * 仅在初始化后生效——测试环境不调用 initLogger 则 log() 完全静默,
 * 保证测试输出纯净、不影响业务逻辑。
 *
 * 同时异步读取 dataDir/logConfig.json 覆盖日志配置;
 * 读取完成前按默认配置(level='info')输出。
 *
 * 日志格式(见 命令.md):[时间戳] [等级] [方法/状态码] [来源] -> [目标] [详情]
 * - 时间戳:YY-MM-DD-HH:mm:ss
 * - 等级:debug/info/warn/error/fatal,统一 5 字符宽度对齐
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
  // 异步加载日志配置(加载前按默认 level 输出);文件缺失/损坏时落盘默认配置,便于用户查看与手动编辑
  fs.readFile(join(dataDir, 'logConfig.json'), 'utf-8')
    .then((raw) => {
      setLogConfig({ ...DEFAULT_LOG_CONFIG, ...(JSON.parse(raw) as Partial<LogConfig>) })
    })
    .catch(() => {
      fs.mkdir(dataDir, { recursive: true })
        .then(() => fs.writeFile(join(dataDir, 'logConfig.json'), JSON.stringify(DEFAULT_LOG_CONFIG, null, 2), 'utf-8'))
        .catch(() => {})
    })
}

function timestamp(): string {
  const d = new Date()
  const pad = (n: number, width = 2) => String(n).padStart(width, '0')
  return `${pad(d.getFullYear() % 100)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

// 等级字段统一 5 字符宽度(fatal/debug 最长);方法/状态码字段统一 6 字符宽度(DELETE 最长)
function formatPrefix(level: LogLevel, methodOrStatus: string, source: Endpoint, target: Endpoint): string {
  return `[${timestamp()}] [${level.padEnd(5)}] [${methodOrStatus.padEnd(6)}] [${source}] -> [${target}] `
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

// 终端 ANSI 前景色(写盘始终为纯文本,颜色仅作用于 console 输出)
const ANSI_COLORS: Record<string, string> = {
  brightCyan: '\x1b[96m', // 亮青色(system 消息)
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  red: '\x1b[31m'
}
const ANSI_RESET = '\x1b[0m'

/**
 * 记录一条日志;低于配置 level 的日志被过滤(不打印不写盘)。
 * 颜色仅作用于 message 内容部分(前缀时间戳/等级/方法/来源/目标永不着色),避免整行着色混乱。
 * @param level debug/info/warn/error/fatal(5 级,数字越大越重要)
 * @param methodOrStatus 请求方向的 HTTP 方法(GET/POST/PUT/DELETE)或响应方向的状态码(200/404/500...)
 * @param source 来源端点:前端 / 后端 / 外部 / 本地
 * @param target 目标端点:前端 / 后端 / 外部 / 本地
 * @param message 详情
 * @param color 可选终端颜色(blue/green/yellow/cyan/red);仅 console 内容着色,写盘始终纯文本
 */
export function log(level: LogLevel, methodOrStatus: string, source: Endpoint, target: Endpoint, message: string, color?: string): void {
  if (!initialized) return
  if (LEVEL_ORDER[level] < LEVEL_ORDER[logConfig.level]) return
  const prefix = formatPrefix(level, methodOrStatus, source, target)
  const colored = color && ANSI_COLORS[color] ? `${ANSI_COLORS[color]}${message}${ANSI_RESET}` : message
  console.log(`${prefix}${colored}`)
  enqueue(`${prefix}${message}`)
}

/**
 * 输出无前缀的多行内容块到终端(如 prompt JSON 展示)。
 * 不写盘、不加日志前缀,便于结构化内容的可读展示;按 info 级过滤。
 * @param text 内容(可含换行)
 * @param color 可选终端颜色(blue/green/yellow/cyan/red)
 */
export function logBlock(text: string, color?: string): void {
  if (!initialized) return
  if (LEVEL_ORDER['info'] < LEVEL_ORDER[logConfig.level]) return
  const colored = color && ANSI_COLORS[color] ? `${ANSI_COLORS[color]}${text}${ANSI_RESET}` : text
  console.log(colored)
}
