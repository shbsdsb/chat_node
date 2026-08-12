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
    expect(() => log('INFO', 'test', 'hi')).not.toThrow()
    expect(spy).not.toHaveBeenCalled()
  })

  it('初始化后写入带时间戳格式的日志文件(串行追加)', async () => {
    initLogger(dir)
    log('INFO', 'ai', 'POST /chat/completions model=gpt-4o')
    log('ERROR', 'chat', 'ERR_API')
    await new Promise((r) => setTimeout(r, 80)) // 等待异步写盘队列
    const content = await readFile(join(dir, 'logs', 'main.log'), 'utf-8')
    const lines = content.trim().split('\n')
    expect(lines).toHaveLength(2)
    expect(lines[0]).toMatch(/^\[\d{2}:\d{2}:\d{2}\.\d{3}\] \[INFO\] \[ai\] POST \/chat\/completions model=gpt-4o$/)
    expect(lines[1]).toMatch(/\[ERROR\] \[chat\] ERR_API$/)
  })

  it('初始化后同时输出到 console.log', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {})
    initLogger(dir)
    log('WARN', 'storage', '磁盘慢')
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0][0] as string).toMatch(/\[WARN\] \[storage\] 磁盘慢$/)
  })
})
