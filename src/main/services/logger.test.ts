import { mkdtemp, readFile, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { initLogger, log } from './logger'

let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ai-log-'))
  vi.restoreAllMocks()
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('logger', () => {
  it('未初始化时静默(不写文件、不输出)', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {})
    expect(() => log('POST', '前端', '后端', 'hi')).not.toThrow()
    expect(spy).not.toHaveBeenCalled()
  })

  it('按 命令.md 格式写入日志文件(串行追加)', async () => {
    initLogger(dir)
    log('POST', '后端', '外部', 'https://api.deepseek.com/chat/completions model=deepseek-v4-flash messages=2')
    log('GET', '前端', '后端', '获取会话列表')
    await new Promise((r) => setTimeout(r, 80)) // 等待异步写盘队列
    const content = await readFile(join(dir, 'logs', 'main.log'), 'utf-8')
    const lines = content.trim().split('\n')
    expect(lines).toHaveLength(2)
    // [YY-MM-DD-HH:mm:ss] [info] [POST] [后端] -> [外部] ...
    expect(lines[0]).toMatch(/^\[\d{2}-\d{2}-\d{2}-\d{2}:\d{2}:\d{2}\] \[info\] \[POST\] \[后端\] -> \[外部\] https:\/\/api\.deepseek\.com/)
    // GET 补齐到 4 字符宽度,与 POST 对齐
    expect(lines[1]).toMatch(/\[GET \] \[前端\] -> \[后端\] 获取会话列表$/)
  })

  it('初始化后同时输出到 console.log', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {})
    initLogger(dir)
    log('POST', '后端', '外部', '200 OK')
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0][0] as string).toMatch(/\[info\] \[POST\] \[后端\] -> \[外部\] 200 OK$/)
  })
})
