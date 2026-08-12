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
    expect(() => log('info', 'POST', '前端', '后端', 'hi')).not.toThrow()
    expect(spy).not.toHaveBeenCalled()
  })

  it('info/debug 级别、请求方法/响应状态码、字段对齐', async () => {
    initLogger(dir)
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
    log('debug', 'DELETE', '后端', '本地', '删除模板 t1')
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0][0] as string).toMatch(/\[debug\] \[DELETE\] \[后端\] -> \[本地\] 删除模板 t1$/)
  })
})
