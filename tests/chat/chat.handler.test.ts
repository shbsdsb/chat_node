import { describe, expect, it, vi } from 'vitest'

// chat.handler.ts 顶部 import 了 electron 的 ipcMain;纯 Node 的 vitest 环境无法加载 electron 包,须 mock
vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn() }
}))

import { runChat } from '../../src/modules/chat/main/ipc/chat.handler'
import { ChatError } from '../../src/modules/chat/main/services/ai.service'
import type { ConversationService } from '../../src/modules/conversations/main/services/conversation.service'
import type { TemplateService } from '../../src/modules/templates/main/services/template.service'
import type { WorldBookService } from '../../src/modules/world-books/main/services/worldBook.service'
import type { SettingsService } from '../../src/modules/settings/main/services/settings.service'

function fakeConversations(overrides: Partial<ConversationService> = {}): ConversationService {
  return {
    listConversations: vi.fn(),
    createConversation: vi.fn(),
    getConversation: vi.fn(),
    deleteConversation: vi.fn(),
    saveMessage: vi.fn(),
    ...overrides
  } as unknown as ConversationService
}

function fakeTemplates(overrides: Partial<TemplateService> = {}): TemplateService {
  return {
    listTemplates: vi.fn(),
    createTemplate: vi.fn(),
    getTemplate: vi.fn(),
    updateTemplate: vi.fn(),
    deleteTemplate: vi.fn(),
    ...overrides
  } as unknown as TemplateService
}

function fakeWorldBooks(overrides: Partial<WorldBookService> = {}): WorldBookService {
  return {
    listWorldBooks: vi.fn(),
    createWorldBook: vi.fn(),
    getWorldBook: vi.fn(),
    updateWorldBook: vi.fn(),
    deleteWorldBook: vi.fn(),
    ...overrides
  } as unknown as WorldBookService
}

function fakeSettings(overrides: Partial<SettingsService> = {}): SettingsService {
  return {
    loadConfig: vi.fn(),
    saveConfig: vi.fn(),
    loadLogConfig: vi.fn(),
    saveLogConfig: vi.fn(),
    ...overrides
  } as unknown as SettingsService
}

function fakeDeps(overrides: {
  conversations?: Partial<ConversationService>
  templates?: Partial<TemplateService>
  worldBooks?: Partial<WorldBookService>
  settings?: Partial<SettingsService>
  stream?: unknown
} = {}) {
  return {
    conversations: fakeConversations(overrides.conversations),
    templates: fakeTemplates(overrides.templates),
    worldBooks: fakeWorldBooks(overrides.worldBooks),
    settings: fakeSettings(overrides.settings),
    stream: (overrides.stream ?? vi.fn()) as never
  }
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
    const deps = fakeDeps({
      settings: { loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'http://x/v1', model: 'm', activeTemplateId: 't1', activeWorldBookId: 'b1' }) },
      templates: { getTemplate: vi.fn().mockResolvedValue(template) },
      worldBooks: { getWorldBook: vi.fn().mockResolvedValue(worldBook) },
      conversations: { getConversation: vi.fn().mockResolvedValue(conv) }
    })
    const saveMessage = deps.conversations.saveMessage as ReturnType<typeof vi.fn>
    const wc = fakeWc()
    const stream = vi.fn(async (_o: unknown, onDelta: (d: string) => void) => {
      onDelta('你')
      onDelta('好')
      return '你好'
    })

    await runChat({ ...deps, stream: stream as never }, wc as never, 'c1', 'hello')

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
    const deps = fakeDeps({
      settings: { loadConfig: vi.fn().mockResolvedValue({ apiKey: '', baseUrl: 'x', model: 'm', activeTemplateId: 't1', activeWorldBookId: 'b1' }) }
    })
    await expect(runChat(deps as never, fakeWc() as never, 'c1', 'hi')).rejects.toMatchObject({
      code: 'ERR_NO_CONFIG'
    })
  })

  it('throws ERR_API when conversation missing', async () => {
    const deps = fakeDeps({
      settings: { loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'x', model: 'm', activeTemplateId: 't1', activeWorldBookId: 'b1' }) },
      templates: { getTemplate: vi.fn().mockResolvedValue(template) },
      worldBooks: { getWorldBook: vi.fn().mockResolvedValue(worldBook) },
      conversations: { getConversation: vi.fn().mockResolvedValue(null) }
    })
    await expect(runChat(deps as never, fakeWc() as never, 'nope', 'hi')).rejects.toMatchObject({
      code: 'ERR_API'
    })
  })

  it('throws ERR_NO_TEMPLATE when no active template', async () => {
    const deps = fakeDeps({
      settings: { loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'x', model: 'm', activeTemplateId: null, activeWorldBookId: 'b1' }) }
    })
    await expect(runChat(deps as never, fakeWc() as never, 'c1', 'hi')).rejects.toMatchObject({
      code: 'ERR_NO_TEMPLATE'
    })
  })

  it('throws ERR_NO_TEMPLATE when active template missing', async () => {
    const deps = fakeDeps({
      settings: { loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'x', model: 'm', activeTemplateId: 'gone', activeWorldBookId: 'b1' }) },
      templates: { getTemplate: vi.fn().mockResolvedValue(null) }
    })
    await expect(runChat(deps as never, fakeWc() as never, 'c1', 'hi')).rejects.toMatchObject({
      code: 'ERR_NO_TEMPLATE'
    })
  })

  it('throws ERR_NO_WORLD_BOOK when no active world book', async () => {
    const deps = fakeDeps({
      settings: { loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'x', model: 'm', activeTemplateId: 't1', activeWorldBookId: null }) },
      templates: { getTemplate: vi.fn().mockResolvedValue(template) }
    })
    await expect(runChat(deps as never, fakeWc() as never, 'c1', 'hi')).rejects.toMatchObject({
      code: 'ERR_NO_WORLD_BOOK'
    })
  })

  it('throws ERR_NO_WORLD_BOOK when active world book missing', async () => {
    const deps = fakeDeps({
      settings: { loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'x', model: 'm', activeTemplateId: 't1', activeWorldBookId: 'gone' }) },
      templates: { getTemplate: vi.fn().mockResolvedValue(template) },
      worldBooks: { getWorldBook: vi.fn().mockResolvedValue(null) }
    })
    await expect(runChat(deps as never, fakeWc() as never, 'c1', 'hi')).rejects.toMatchObject({
      code: 'ERR_NO_WORLD_BOOK'
    })
  })

  it('passes worldBook into buildMessages result', async () => {
    const wb = { id: 'b1', name: '主世界', createdAt: 1, updatedAt: 1, entries: [{ id: 'w1', name: '城市', address: 'system_depth' as const, order: 0, mode: 'constant' as const, triggerKeywords: [], excludeKeywords: [], content: '伊甸城' }] }
    const deps = fakeDeps({
      settings: { loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'x', model: 'm', activeTemplateId: 't1', activeWorldBookId: 'b1' }) },
      templates: { getTemplate: vi.fn().mockResolvedValue({ ...template, order: ['system_depth', 'chat_history', 'user_input', 'character_before', 'character_after', 'user_depth'] }) },
      worldBooks: { getWorldBook: vi.fn().mockResolvedValue(wb) },
      conversations: { getConversation: vi.fn().mockResolvedValue(conv) }
    })
    const stream = vi.fn(async (_o: unknown) => '回复')
    await runChat({ ...deps, stream: stream as never }, fakeWc() as never, 'c1', 'hello')
    const streamArg = stream.mock.calls[0][0] as { messages: { role: string; content: string }[] }
    expect(streamArg.messages[0]).toEqual({ role: 'system', content: '伊甸城' })
  })

  it('forwards thinking deltas and saves thinking on assistant message', async () => {
    const deps = fakeDeps({
      settings: { loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'http://x/v1', model: 'm', activeTemplateId: 't1', activeWorldBookId: 'b1' }) },
      templates: { getTemplate: vi.fn().mockResolvedValue(template) },
      worldBooks: { getWorldBook: vi.fn().mockResolvedValue(worldBook) },
      conversations: { getConversation: vi.fn().mockResolvedValue(conv) }
    })
    const saveMessage = deps.conversations.saveMessage as ReturnType<typeof vi.fn>
    const wc = fakeWc()
    const stream = vi.fn(async (_o: unknown, _onDelta: (d: string) => void, onThinking?: (t: string) => void) => {
      onThinking?.('思')
      onThinking?.('考')
      return '回复'
    })

    await runChat({ ...deps, stream: stream as never }, wc as never, 'c1', 'hello')

    const deltas = wc.sent.filter((s) => s.channel === 'chat:delta')
    expect(deltas).toHaveLength(2)
    expect(deltas[0].payload).toEqual({ conversationId: 'c1', thinking: '思' })
    expect(deltas[1].payload).toEqual({ conversationId: 'c1', thinking: '考' })
    expect(saveMessage.mock.calls[1][1]).toMatchObject({ role: 'assistant', content: '回复', thinking: '思考' })
  })

  it('ChatError is exported', () => {
    expect(new ChatError('ERR_API', 'x').code).toBe('ERR_API')
  })
})
