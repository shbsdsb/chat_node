import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatError, streamChat } from '../../src/modules/chat/main/services/ai.service'
import { initLogger, setLogConfig } from '../../src/core/logger/logger.service'

const { mockCreate } = vi.hoisted(() => ({ mockCreate: vi.fn() }))

vi.mock('openai', () => ({
  // vitest 4:被 new 调用的 mock 必须是 class(箭头函数不能 new)
  default: class {
    chat = { completions: { create: mockCreate } }
  }
}))

type StreamChunk =
  | { content?: string; reasoning_content?: string }
  | string
  | { choices: { delta?: { content?: string; reasoning_content?: string } }[] }

async function* fakeStream(chunks: StreamChunk[]): AsyncGenerator<{ choices: { delta?: { content?: string; reasoning_content?: string } }[] }> {
  for (const c of chunks) {
    if (typeof c === 'string') yield { choices: [{ delta: { content: c } }] }
    else if ('choices' in c) yield c
    else yield { choices: [{ delta: c }] }
  }
}

const opts = {
  apiKey: 'sk-test',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  messages: [{ role: 'user' as const, content: '你好' }]
}

beforeEach(() => {
  mockCreate.mockReset()
})

describe('streamChat', () => {
  it('streams deltas and returns full text', async () => {
    mockCreate.mockResolvedValue(fakeStream(['你', '好', '!']))
    const deltas: string[] = []
    const full = await streamChat(opts, (d) => deltas.push(d))
    expect(deltas).toEqual(['你', '好', '!'])
    expect(full).toBe('你好!')
  })

  it('throws ERR_NO_CONFIG when apiKey is empty', async () => {
    await expect(streamChat({ ...opts, apiKey: '' }, () => {})).rejects.toMatchObject({ code: 'ERR_NO_CONFIG' })
  })

  it('maps HTTP status errors to ERR_API', async () => {
    mockCreate.mockRejectedValue({ status: 401, message: 'Invalid API key' })
    await expect(streamChat(opts, () => {})).rejects.toMatchObject({ code: 'ERR_API' })
  })

  it('maps network errors to ERR_NETWORK', async () => {
    mockCreate.mockRejectedValue(new Error('ECONNREFUSED'))
    await expect(streamChat(opts, () => {})).rejects.toMatchObject({ code: 'ERR_NETWORK' })
  })

  it('throws ERR_CANCELLED when aborted', async () => {
    const ac = new AbortController()
    ac.abort()
    mockCreate.mockRejectedValue(new Error('aborted'))
    await expect(streamChat({ ...opts, signal: ac.signal }, () => {})).rejects.toMatchObject({
      code: 'ERR_CANCELLED'
    })
  })

  it('streams reasoning_content into onThinking separately from content', async () => {
    mockCreate.mockResolvedValue(
      fakeStream([
        { reasoning_content: '先', content: '你' },
        { reasoning_content: '思考', content: '好' },
        { content: '!' }
      ])
    )
    const deltas: string[] = []
    const thinks: string[] = []
    const full = await streamChat(opts, (d) => deltas.push(d), (t) => thinks.push(t))
    expect(deltas).toEqual(['你', '好', '!'])
    expect(thinks).toEqual(['先', '思考'])
    expect(full).toBe('你好!')
  })

  it('skips chunks without reasoning_content and tolerates missing onThinking', async () => {
    mockCreate.mockResolvedValue(fakeStream([{ content: 'ok' }]))
    const thinks: string[] = []
    const full = await streamChat(opts, () => {}, (t) => thinks.push(t))
    expect(thinks).toEqual([])
    expect(full).toBe('ok')
    // onThinking 缺省(undefined)时安全:thinking 存在也不抛错
    mockCreate.mockResolvedValue(fakeStream([{ reasoning_content: 't', content: 'ok' }]))
    await expect(streamChat(opts, () => {})).resolves.toBe('ok')
  })

  it('empty choices frame does not abort the stream', async () => {
    mockCreate.mockResolvedValue(fakeStream([{ choices: [] }, { content: '好' }]))
    const thinks: string[] = []
    const full = await streamChat(opts, () => {}, (t) => thinks.push(t))
    expect(thinks).toEqual([])
    expect(full).toBe('好')
  })

  it('empty delta frame does not abort the stream', async () => {
    mockCreate.mockResolvedValue(fakeStream([{ choices: [{ delta: {} }] }, { content: '好' }]))
    const thinks: string[] = []
    const full = await streamChat(opts, () => {}, (t) => thinks.push(t))
    expect(thinks).toEqual([])
    expect(full).toBe('好')
  })
})

describe('streamChat apiInfo 日志开关', () => {
  let dir: string
  let spy: ReturnType<typeof vi.spyOn>

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'ai-log-'))
    spy = vi.spyOn(console, 'log').mockImplementation(() => {})
    initLogger(dir)
  })

  afterEach(async () => {
    spy.mockRestore()
    await new Promise((r) => setTimeout(r, 80)) // 等待异步写盘队列完成后再清理
    await rm(dir, { recursive: true, force: true })
  })

  it('accessDetails=false 时不输出端点/model', async () => {
    setLogConfig({ level: 'debug', apiInfo: { accessDetails: false, prompt: false } })
    mockCreate.mockResolvedValue(fakeStream(['ok']))
    await streamChat(opts, () => {})
    const lines: string[] = spy.mock.calls.map((c: unknown[]) => c[0] as string)
    expect(lines.some((l) => l.includes('https://api.openai.com/v1') || l.includes('gpt-4o-mini'))).toBe(false)
  })

  it('prompt=true 时以干净多行 JSON 块输出组合提示词(无日志前缀、按 role 着色)', async () => {
    // 使用默认 info 级别:验证 prompt 开关独立于 Level 生效(回归测试,曾因 debug 级被 info 过滤)
    setLogConfig({ level: 'info', apiInfo: { accessDetails: true, prompt: true } })
    mockCreate.mockResolvedValue(fakeStream(['ok']))
    await streamChat(opts, () => {})
    const lines: string[] = spy.mock.calls.map((c: unknown[]) => c[0] as string)
    // 头尾结构行(青色)与每条消息 JSON(user role → 绿色 ANSI 码)
    expect(lines.some((l) => l.includes('Chat Completion request: { "messages": ['))).toBe(true)
    expect(lines.some((l) => l.includes('] }'))).toBe(true)
    expect(lines.some((l) => l.includes('\x1b[32m') && l.includes('"role": "user"'))).toBe(true)
    // 多行 content:每行独立 JSON 字符串(JSON.stringify(line) 保留真实换行分行)
    expect(lines.some((l) => l.includes('"你好"'))).toBe(true)
    // 无每行日志前缀:prompt 内容行不带 [时间戳] [info] 前缀(颜色码后直接是 { "role")
    expect(lines.some((l) => l.includes('{ "role": "user"') && !l.includes('] [info'))).toBe(true)
  })
})
