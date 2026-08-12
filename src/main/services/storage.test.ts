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
    const cfg = { apiKey: 'sk-test', baseUrl: 'http://localhost:11434/v1', model: 'llama3', activeTemplateId: 't1' }
    await storage.saveConfig(cfg)
    expect(await storage.loadConfig()).toEqual(cfg)
  })

  describe('templates', () => {
    it('creates template with default order and empty entries', async () => {
      const t = await storage.createTemplate()
      expect(t.name).toBe('新模板')
      expect(t.order).toEqual(['chat_history', 'user_input'])
      expect(t.entries).toEqual([])
    })

    it('lists templates sorted by updatedAt desc', async () => {
      const t1 = await storage.createTemplate()
      await new Promise((r) => setTimeout(r, 5))
      const t2 = await storage.createTemplate()
      await storage.updateTemplate({ ...t1, name: '改名' })
      const list = await storage.listTemplates()
      expect(list).toHaveLength(2)
      expect(list[0].name).toBe('改名')
      expect(list[1].id).toBe(t2.id)
    })

    it('gets template by id and null for missing', async () => {
      const t = await storage.createTemplate()
      expect((await storage.getTemplate(t.id))?.id).toBe(t.id)
      expect(await storage.getTemplate('nope')).toBeNull()
    })

    it('updateTemplate persists full template and bumps updatedAt', async () => {
      const t = await storage.createTemplate()
      const next = { ...t, name: '新名字', entries: [{ id: 'e1', role: 'system' as const, content: 'hi', kind: 'text' as const }] }
      await storage.updateTemplate(next)
      const got = await storage.getTemplate(t.id)
      expect(got?.name).toBe('新名字')
      expect(got?.entries[0].content).toBe('hi')
      expect(got!.updatedAt).toBeGreaterThanOrEqual(t.updatedAt)
    })

    it('deletes a template', async () => {
      const t = await storage.createTemplate()
      await storage.deleteTemplate(t.id)
      expect(await storage.getTemplate(t.id)).toBeNull()
      expect(await storage.listTemplates()).toHaveLength(0)
    })

    it('loadConfig includes activeTemplateId default null', async () => {
      const cfg = await storage.loadConfig()
      expect(cfg.activeTemplateId).toBeNull()
    })

    it('rejects template ids with path separators or traversal', async () => {
      await expect(storage.getTemplate('../config')).rejects.toThrow()
      await expect(storage.getTemplate('a/b')).rejects.toThrow()
      await expect(storage.deleteTemplate('..\\x')).rejects.toThrow()
    })

    it('saveConfig persists activeTemplateId', async () => {
      const cfg = await storage.loadConfig()
      await storage.saveConfig({ ...cfg, activeTemplateId: 't1' })
      expect((await storage.loadConfig()).activeTemplateId).toBe('t1')
    })
  })
})
