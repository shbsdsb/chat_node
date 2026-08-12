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

  it('请求方向输出 HTTP 方法、响应方向输出状态码,字段 6 字符对齐', async () => {
    initLogger(dir)
    // 请求方向:前端→后端、后端→外部、后端→本地 用 HTTP 方法
    log('GET', '前端', '后端', '获取会话列表')
    log('POST', '后端', '外部', 'https://api.deepseek.com/chat/completions model=deepseek-v4-flash messages=2')
    log('GET', '后端', '本地', '读取会话 e327f2b4')
    // 响应方向:外部→后端、本地→后端、后端→前端 用状态码
    log('200', '外部', '后端', '200 OK in 2936ms')
    log('404', '本地', '后端', '会话不存在 e327f2b4')
    log('200', '后端', '前端', '回复完成 in 2939ms')
    await new Promise((r) => setTimeout(r, 80)) // 等待异步写盘队列
    const content = await readFile(join(dir, 'logs', 'main.log'), 'utf-8')
    const lines = content.trim().split('\n')
    expect(lines).toHaveLength(6)
    // 时间戳 [YY-MM-DD-HH:mm:ss] [info] [字段6位] [来源] -> [目标]
    expect(lines[0]).toMatch(/^\[\d{2}-\d{2}-\d{2}-\d{2}:\d{2}:\d{2}\] \[info\] \[GET   \] \[前端\] -> \[后端\] 获取会话列表$/)
    expect(lines[1]).toMatch(/\[POST  \] \[后端\] -> \[外部\] https:\/\/api\.deepseek\.com/)
    expect(lines[2]).toMatch(/\[GET   \] \[后端\] -> \[本地\] 读取会话 e327f2b4$/)
    expect(lines[3]).toMatch(/\[200   \] \[外部\] -> \[后端\] 200 OK in 2936ms$/)
    expect(lines[4]).toMatch(/\[404   \] \[本地\] -> \[后端\] 会话不存在 e327f2b4$/)
    expect(lines[5]).toMatch(/\[200   \] \[后端\] -> \[前端\] 回复完成 in 2939ms$/)
  })

  it('初始化后同时输出到 console.log', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {})
    initLogger(dir)
    log('DELETE', '后端', '本地', '删除模板 t1')
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0][0] as string).toMatch(/\[DELETE\] \[后端\] -> \[本地\] 删除模板 t1$/)
  })
})
