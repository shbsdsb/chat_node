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
    const cfg = { apiKey: 'sk-test', baseUrl: 'http://localhost:11434/v1', model: 'llama3', activeTemplateId: 't1', activeWorldBookId: null }
    await storage.saveConfig(cfg)
    expect(await storage.loadConfig()).toEqual(cfg)
  })

  describe('templates', () => {
    it('creates template with default order and empty entries', async () => {
      const t = await storage.createTemplate()
      expect(t.name).toBe('新模板')
      expect(t.order).toEqual(['chat_history', 'user_input', 'character_before', 'character_after', 'system_depth', 'user_depth'])
      expect(t.entries).toEqual([])
    })

    it('lists templates sorted by updatedAt desc', async () => {
      const { mkdir, writeFile } = await import('fs/promises')
      await mkdir(join(dir, 'templates'), { recursive: true })
      await writeFile(join(dir, 'templates', 'a.json'), JSON.stringify({ id: 'a', name: '旧模板', createdAt: 1, updatedAt: 1, order: ['chat_history', 'user_input', 'character_before', 'character_after', 'system_depth', 'user_depth'], entries: [] }), 'utf-8')
      await writeFile(join(dir, 'templates', 'b.json'), JSON.stringify({ id: 'b', name: '新模板', createdAt: 1, updatedAt: 2, order: ['chat_history', 'user_input', 'character_before', 'character_after', 'system_depth', 'user_depth'], entries: [] }), 'utf-8')
      const list = await storage.listTemplates()
      expect(list).toHaveLength(2)
      expect(list[0].name).toBe('新模板') // updatedAt 2 最新
      expect(list[1].name).toBe('旧模板')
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

    it('loadConfig includes activeTemplateId and activeWorldBookId default null', async () => {
      const cfg = await storage.loadConfig()
      expect(cfg.activeTemplateId).toBeNull()
      expect(cfg.activeWorldBookId).toBeNull()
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

  describe('worldbooks', () => {
    it('creates world book with default name and empty entries', async () => {
      const wb = await storage.createWorldBook()
      expect(wb.name).toBe('新世界书')
      expect(wb.entries).toEqual([])
    })

    it('lists world books sorted by updatedAt desc', async () => {
      const { mkdir, writeFile } = await import('fs/promises')
      await mkdir(join(dir, 'worldbooks'), { recursive: true })
      await writeFile(join(dir, 'worldbooks', 'a.json'), JSON.stringify({ id: 'a', name: '旧世界书', createdAt: 1, updatedAt: 1, entries: [] }), 'utf-8')
      await writeFile(join(dir, 'worldbooks', 'b.json'), JSON.stringify({ id: 'b', name: '新世界书', createdAt: 1, updatedAt: 2, entries: [] }), 'utf-8')
      const list = await storage.listWorldBooks()
      expect(list).toHaveLength(2)
      expect(list[0].name).toBe('新世界书') // updatedAt 2 最新
      expect(list[1].name).toBe('旧世界书')
    })

    it('gets world book by id and null for missing', async () => {
      const wb = await storage.createWorldBook()
      expect((await storage.getWorldBook(wb.id))?.id).toBe(wb.id)
      expect(await storage.getWorldBook('nope')).toBeNull()
    })

    it('updateWorldBook persists entries and bumps updatedAt', async () => {
      const wb = await storage.createWorldBook()
      const next = {
        ...wb,
        entries: [{ id: 'e1', name: '城市', address: 'system_depth' as const, order: 0, mode: 'constant' as const, triggerKeywords: [], excludeKeywords: [], content: 'hi' }]
      }
      await storage.updateWorldBook(next)
      const got = await storage.getWorldBook(wb.id)
      expect(got?.entries[0].content).toBe('hi')
      expect(got!.updatedAt).toBeGreaterThanOrEqual(wb.updatedAt)
    })

    it('deletes a world book', async () => {
      const wb = await storage.createWorldBook()
      await storage.deleteWorldBook(wb.id)
      expect(await storage.getWorldBook(wb.id)).toBeNull()
      expect(await storage.listWorldBooks()).toHaveLength(0)
    })

    it('rejects world book ids with path separators or traversal', async () => {
      await expect(storage.getWorldBook('../config')).rejects.toThrow()
      await expect(storage.getWorldBook('a/b')).rejects.toThrow()
      await expect(storage.deleteWorldBook('..\\x')).rejects.toThrow()
    })
  })

  describe('logConfig', () => {
    it('loadLogConfig returns DEFAULT_LOG_CONFIG when file missing', async () => {
      expect(await storage.loadLogConfig()).toEqual({ level: 'info', apiInfo: { accessDetails: true, prompt: true } })
    })

    it('saves and loads logConfig', async () => {
      const cfg = { level: 'debug' as const, apiInfo: { accessDetails: false, prompt: false } }
      await storage.saveLogConfig(cfg)
      expect(await storage.loadLogConfig()).toEqual(cfg)
    })
  })

  it('旧模板读取时自动补齐地址固定条目', async () => {
    // 手工写入一个旧格式模板文件(order 仅含 chat_history/user_input)
    const { mkdir, writeFile } = await import('fs/promises')
    const t = { id: 'old', name: '旧模板', createdAt: 1, updatedAt: 1, order: ['chat_history', 'user_input'], entries: [] }
    await mkdir(join(dir, 'templates'), { recursive: true })
    await writeFile(join(dir, 'templates', 'old.json'), JSON.stringify(t), 'utf-8')
    const got = await storage.getTemplate('old')
    expect(got?.order).toContain('system_depth')
    expect(got?.order).toContain('character_before')
  })
})
