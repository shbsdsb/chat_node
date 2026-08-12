import { describe, expect, it, vi } from 'vitest'

// chat.ts 顶部 import 了 electron 的 ipcMain;纯 Node 的 vitest 环境无法加载 electron 包,须 mock
vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn() }
}))

import { runChat } from './chat'
import { ChatError } from '../services/ai'
import type { Storage } from '../services/storage'

function fakeStorage(overrides: Partial<Storage> = {}): Storage {
  return {
    listConversations: vi.fn(),
    createConversation: vi.fn(),
    getConversation: vi.fn(),
    deleteConversation: vi.fn(),
    saveMessage: vi.fn(),
    loadConfig: vi.fn(),
    saveConfig: vi.fn(),
    listTemplates: vi.fn(),
    createTemplate: vi.fn(),
    getTemplate: vi.fn(),
    updateTemplate: vi.fn(),
    deleteTemplate: vi.fn(),
    listWorldBooks: vi.fn(),
    createWorldBook: vi.fn(),
    getWorldBook: vi.fn(),
    updateWorldBook: vi.fn(),
    deleteWorldBook: vi.fn(),
    loadLogConfig: vi.fn(),
    saveLogConfig: vi.fn(),
    ...overrides
  } as unknown as Storage
}

function fakeWc() {
  const sent: { channel: string; payload: unknown }[] = []
  return {
    sent,
    send: (channel: string, payload: unknown) => sent.push({ channel, payload })
  }
}

const conv = {
  id: 'c1',
  title: 't',
  createdAt: 1,
  updatedAt: 1,
  messages: [{ id: 'm0', role: 'assistant' as const, content: '之前回复', createdAt: 1 }]
}

const worldBook = { id: 'b1', name: '主世界', createdAt: 1, updatedAt: 1, entries: [] }
const template = {
  id: 't1',
  name: 't',
  createdAt: 1,
  updatedAt: 1,
  order: ['chat_history', 'user_input', 'character_before', 'character_after', 'system_depth', 'user_depth'],
  entries: []
}

describe('runChat', () => {
  it('saves user message, streams deltas, saves assistant reply, emits done', async () => {
    const storage = fakeStorage({
      loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'http://x/v1', model: 'm', activeTemplateId: 't1', activeWorldBookId: 'b1' }),
      getTemplate: vi.fn().mockResolvedValue(template),
      getWorldBook: vi.fn().mockResolvedValue(worldBook),
      getConversation: vi.fn().mockResolvedValue(conv)
    })
    const saveMessage = storage.saveMessage as ReturnType<typeof vi.fn>
    const wc = fakeWc()
    const stream = vi.fn(async (_o: unknown, onDelta: (d: string) => void) => {
      onDelta('你')
      onDelta('好')
      return '你好'
    })

    await runChat({ storage, stream: stream as never }, wc as never, 'c1', 'hello')

    expect(saveMessage).toHaveBeenCalledTimes(2)
    expect(saveMessage.mock.calls[0][1]).toMatchObject({ role: 'user', content: 'hello' })
    expect(saveMessage.mock.calls[1][1]).toMatchObject({ role: 'assistant', content: '你好' })
    expect(wc.sent.filter((s) => s.channel === 'chat:delta')).toHaveLength(2)
    expect(wc.sent.some((s) => s.channel === 'chat:done' && (s.payload as { fullText: string }).fullText === '你好')).toBe(true)
    // 拼接结果由模板决定:chat_history 占位符引入历史,user_input 引入本次输入
    const streamArg = stream.mock.calls[0][0] as { messages: { role: string; content: string }[] }
    expect(streamArg.messages).toEqual([
      { role: 'assistant', content: '之前回复' },
      { role: 'user', content: 'hello' }
    ])
  })

  it('throws ERR_NO_CONFIG when apiKey is empty', async () => {
    const storage = fakeStorage({
      loadConfig: vi.fn().mockResolvedValue({ apiKey: '', baseUrl: 'x', model: 'm', activeTemplateId: 't1', activeWorldBookId: 'b1' })
    })
    await expect(runChat({ storage, stream: vi.fn() as never }, fakeWc() as never, 'c1', 'hi')).rejects.toMatchObject({
      code: 'ERR_NO_CONFIG'
    })
  })

  it('throws ERR_API when conversation missing', async () => {
    const storage = fakeStorage({
      loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'x', model: 'm', activeTemplateId: 't1', activeWorldBookId: 'b1' }),
      getTemplate: vi.fn().mockResolvedValue(template),
      getWorldBook: vi.fn().mockResolvedValue(worldBook),
      getConversation: vi.fn().mockResolvedValue(null)
    })
    await expect(runChat({ storage, stream: vi.fn() as never }, fakeWc() as never, 'nope', 'hi')).rejects.toMatchObject({
      code: 'ERR_API'
    })
  })

  it('throws ERR_NO_TEMPLATE when no active template', async () => {
    const storage = fakeStorage({
      loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'x', model: 'm', activeTemplateId: null, activeWorldBookId: 'b1' })
    })
    await expect(runChat({ storage, stream: vi.fn() as never }, fakeWc() as never, 'c1', 'hi')).rejects.toMatchObject({
      code: 'ERR_NO_TEMPLATE'
    })
  })

  it('throws ERR_NO_TEMPLATE when active template missing', async () => {
    const storage = fakeStorage({
      loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'x', model: 'm', activeTemplateId: 'gone', activeWorldBookId: 'b1' }),
      getTemplate: vi.fn().mockResolvedValue(null)
    })
    await expect(runChat({ storage, stream: vi.fn() as never }, fakeWc() as never, 'c1', 'hi')).rejects.toMatchObject({
      code: 'ERR_NO_TEMPLATE'
    })
  })

  it('throws ERR_NO_WORLD_BOOK when no active world book', async () => {
    const storage = fakeStorage({
      loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'x', model: 'm', activeTemplateId: 't1', activeWorldBookId: null }),
      getTemplate: vi.fn().mockResolvedValue(template)
    })
    await expect(runChat({ storage, stream: vi.fn() as never }, fakeWc() as never, 'c1', 'hi')).rejects.toMatchObject({
      code: 'ERR_NO_WORLD_BOOK'
    })
  })

  it('throws ERR_NO_WORLD_BOOK when active world book missing', async () => {
    const storage = fakeStorage({
      loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'x', model: 'm', activeTemplateId: 't1', activeWorldBookId: 'gone' }),
      getTemplate: vi.fn().mockResolvedValue(template),
      getWorldBook: vi.fn().mockResolvedValue(null)
    })
    await expect(runChat({ storage, stream: vi.fn() as never }, fakeWc() as never, 'c1', 'hi')).rejects.toMatchObject({
      code: 'ERR_NO_WORLD_BOOK'
    })
  })

  it('passes worldBook into buildMessages result', async () => {
    const wb = { id: 'b1', name: '主世界', createdAt: 1, updatedAt: 1, entries: [{ id: 'w1', name: '城市', address: 'system_depth' as const, order: 0, mode: 'constant' as const, triggerKeywords: [], excludeKeywords: [], content: '伊甸城' }] }
    const storage = fakeStorage({
      loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'x', model: 'm', activeTemplateId: 't1', activeWorldBookId: 'b1' }),
      getTemplate: vi.fn().mockResolvedValue({ ...template, order: ['system_depth', 'chat_history', 'user_input', 'character_before', 'character_after', 'user_depth'] }),
      getWorldBook: vi.fn().mockResolvedValue(wb),
      getConversation: vi.fn().mockResolvedValue(conv)
    })
    const stream = vi.fn(async (_o: unknown) => '回复')
    await runChat({ storage, stream: stream as never }, fakeWc() as never, 'c1', 'hello')
    const streamArg = stream.mock.calls[0][0] as { messages: { role: string; content: string }[] }
    expect(streamArg.messages[0]).toEqual({ role: 'system', content: '伊甸城' })
  })

  it('ChatError is exported', () => {
    expect(new ChatError('ERR_API', 'x').code).toBe('ERR_API')
  })
})
