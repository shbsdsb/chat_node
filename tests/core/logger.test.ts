import { mkdtemp, readFile, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { initLogger, log, logBlock, setLogConfig } from '../../src/core/logger/logger.service'

let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ai-log-'))
  vi.restoreAllMocks()
})

afterEach(async () => {
  // 等待异步写盘队列与 logConfig.json 生成完成,避免 ENOTEMPTY
  await new Promise((r) => setTimeout(r, 120))
  await rm(dir, { recursive: true, force: true })
})

describe('logger', () => {
  it('未初始化时静默(不写文件、不输出)', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {})
    expect(() => log('info', 'POST', '前端', '后端', 'hi')).not.toThrow()
    expect(spy).not.toHaveBeenCalled()
  })

  it('info/debug 级别、请求方法/响应状态码、字段对齐', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {})
    initLogger(dir)
    setLogConfig({ level: 'debug', apiInfo: { accessDetails: true, prompt: true } })
    // 核心链路:info 级别,请求方向用 HTTP 方法
    log('info', 'POST', '前端', '后端', '接收请求 conversation=e327f2b4')
    log('info', 'POST', '后端', '外部', 'https://api.deepseek.com/chat/completions model=v4 messages=2')
    // 本地 IO:debug 级别
    log('debug', 'GET', '后端', '本地', '读取会话 e327f2b4')
    // 响应方向用状态码
    log('info', '200', '外部', '后端', '响应成功 duration=2936ms')
    log('debug', '404', '本地', '后端', '会话不存在 e327f2b4')
    log('info', '200', '后端', '前端', '回复完成 total=2939ms')
    await new Promise((r) => setTimeout(r, 80)) // 等待异步写盘队列
    const content = await readFile(join(dir, 'logs', 'main.log'), 'utf-8')
    const lines = content.trim().split('\n')
    expect(lines).toHaveLength(6)
    // [YY-MM-DD-HH:mm:ss] [info ] [POST  ] [前端] -> [后端] ...
    expect(lines[0]).toMatch(/^\[\d{2}-\d{2}-\d{2}-\d{2}:\d{2}:\d{2}\] \[info \] \[POST  \] \[前端\] -> \[后端\] 接收请求 conversation=e327f2b4$/)
    expect(lines[1]).toMatch(/\[info \] \[POST  \] \[后端\] -> \[外部\] https:\/\/api\.deepseek\.com/)
    expect(lines[2]).toMatch(/\[debug\] \[GET   \] \[后端\] -> \[本地\] 读取会话 e327f2b4$/)
    expect(lines[3]).toMatch(/\[info \] \[200   \] \[外部\] -> \[后端\] 响应成功 duration=2936ms$/)
    expect(lines[4]).toMatch(/\[debug\] \[404   \] \[本地\] -> \[后端\] 会话不存在 e327f2b4$/)
    expect(lines[5]).toMatch(/\[info \] \[200   \] \[后端\] -> \[前端\] 回复完成 total=2939ms$/)
  })

  it('初始化后同时输出到 console.log', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {})
    initLogger(dir)
    setLogConfig({ level: 'debug', apiInfo: { accessDetails: true, prompt: true } })
    log('debug', 'DELETE', '后端', '本地', '删除模板 t1')
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0][0] as string).toMatch(/\[debug\] \[DELETE\] \[后端\] -> \[本地\] 删除模板 t1$/)
  })

  it('logConfig.json 缺失时 initLogger 自动生成默认配置', async () => {
    initLogger(dir)
    await new Promise((r) => setTimeout(r, 80))
    const raw = await readFile(join(dir, 'logConfig.json'), 'utf-8')
    expect(JSON.parse(raw)).toEqual({ level: 'info', apiInfo: { accessDetails: true, prompt: true } })
  })

  it('color 参数:仅 message 内容着色,前缀不着色,写盘为纯文本', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {})
    initLogger(dir)
    setLogConfig({ level: 'debug', apiInfo: { accessDetails: true, prompt: true } })
    log('info', 'POST', '后端', '外部', 'hello world', 'green')
    await new Promise((r) => setTimeout(r, 80))
    const consoleLine = spy.mock.calls[0][0] as string
    // 前缀(时间戳/info/POST/来源)不着色,内容被绿色 ANSI 包裹
    expect(consoleLine).toMatch(/^\[\d{2}-\d{2}-\d{2}-\d{2}:\d{2}:\d{2}\] \[info \] \[POST  \] \[后端\] -> \[外部\] \x1b\[32mhello world\x1b\[0m$/)
    // 写盘文件:无 ANSI 转义码
    const fileContent = await readFile(join(dir, 'logs', 'main.log'), 'utf-8')
    expect(fileContent).not.toContain('\x1b[')
    expect(fileContent).toContain('hello world')
  })

  it('logBlock:无前缀多行块输出,着色作用于整块', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {})
    initLogger(dir)
    setLogConfig({ level: 'info', apiInfo: { accessDetails: true, prompt: true } })
    logBlock('Chat Completion request: { "messages": [', 'yellow')
    logBlock('  { "role": "user", "content": ', 'green')
    logBlock('    "hi",', 'green')
    logBlock('] }', 'yellow')
    const lines = spy.mock.calls.map((c: unknown[]) => c[0] as string)
    // 无前缀:不以 [ 时间戳 开头;结构行黄色、内容行绿色
    expect(lines[0].startsWith('\x1b[33m')).toBe(true)
    expect(lines[0]).not.toMatch(/^\[\d{2}-\d{2}-\d{2}/)
    expect(lines[0]).toContain('Chat Completion request:')
    expect(lines[1]).toContain('\x1b[32m')
  })
})

describe('logger level filter', () => {
  it('低于配置 level 的日志不输出(不打印不写盘)', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {})
    initLogger(dir)
    setLogConfig({ level: 'warn', apiInfo: { accessDetails: true, prompt: true } })
    log('info', 'POST', '前端', '后端', '应被过滤')
    log('warn', '500', '后端', '前端', '应输出')
    await new Promise((r) => setTimeout(r, 80))
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0][0] as string).toMatch(/\[warn \] \[500   \] \[后端\] -> \[前端\] 应输出$/)
  })

  it('fatal 始终输出(最高级)', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {})
    initLogger(dir)
    setLogConfig({ level: 'fatal', apiInfo: { accessDetails: true, prompt: true } })
    log('fatal', '500', '后端', '前端', '崩溃')
    expect(spy).toHaveBeenCalledTimes(1)
  })
})
