import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatError, streamChat } from './ai'

const { mockCreate } = vi.hoisted(() => ({ mockCreate: vi.fn() }))

vi.mock('openai', () => ({
  // vitest 4:被 new 调用的 mock 必须是 class(箭头函数不能 new)
  default: class {
    chat = { completions: { create: mockCreate } }
  }
}))

async function* fakeStream(chunks: string[]): AsyncGenerator<{ choices: { delta: { content?: string } }[] }> {
  for (const c of chunks) {
    yield { choices: [{ delta: { content: c } }] }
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
})
