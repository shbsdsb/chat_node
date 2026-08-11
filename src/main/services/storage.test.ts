import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createStorage, DEFAULT_CONFIG } from './storage'

let dir: string
let storage: ReturnType<typeof createStorage>

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ai-chat-'))
  storage = createStorage(dir)
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('storage', () => {
  it('creates and lists conversations sorted by updatedAt desc', async () => {
    const c1 = await storage.createConversation()
    await storage.saveMessage(c1.id, { id: 'm1', role: 'user', content: 'hi', createdAt: 1 })
    // 等待一瞬,确保 c2.updatedAt 严格大于 c1.updatedAt(避免同毫秒排序不稳定)
    await new Promise((r) => setTimeout(r, 5))
    const c2 = await storage.createConversation('第二个')
    const list = await storage.listConversations()
    expect(list).toHaveLength(2)
    expect(list[0].id).toBe(c2.id)
    expect(list[1].id).toBe(c1.id)
  })

  it('createConversation defaults title to 新对话', async () => {
    const conv = await storage.createConversation()
    expect(conv.title).toBe('新对话')
    expect(conv.messages).toEqual([])
  })

  it('gets a conversation by id', async () => {
    const conv = await storage.createConversation('测试')
    const got = await storage.getConversation(conv.id)
    expect(got?.title).toBe('测试')
    expect(got?.id).toBe(conv.id)
  })

  it('returns null for missing conversation', async () => {
    expect(await storage.getConversation('nope')).toBeNull()
  })

  it('saveMessage appends message and bumps updatedAt', async () => {
    const conv = await storage.createConversation()
    await storage.saveMessage(conv.id, { id: 'm1', role: 'user', content: '你好', createdAt: 2 })
    const got = await storage.getConversation(conv.id)
    expect(got?.messages).toHaveLength(1)
    expect(got?.messages[0].content).toBe('你好')
    expect(got!.updatedAt).toBeGreaterThanOrEqual(conv.updatedAt)
  })

  it('saveMessage throws for unknown conversation', async () => {
    await expect(storage.saveMessage('nope', { id: 'm1', role: 'user', content: 'x', createdAt: 1 })).rejects.toThrow()
  })

  it('deletes a conversation', async () => {
    const conv = await storage.createConversation()
    await storage.deleteConversation(conv.id)
    expect(await storage.getConversation(conv.id)).toBeNull()
    expect(await storage.listConversations()).toHaveLength(0)
  })

  it('loadConfig returns DEFAULT_CONFIG when file missing', async () => {
    expect(await storage.loadConfig()).toEqual(DEFAULT_CONFIG)
  })

  it('saves and loads config', async () => {
    const cfg = { apiKey: 'sk-test', baseUrl: 'http://localhost:11434/v1', model: 'llama3' }
    await storage.saveConfig(cfg)
    expect(await storage.loadConfig()).toEqual(cfg)
  })
})
