import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createConversationService } from '../../src/modules/conversations/main/services/conversation.service'

let dir: string
let service: ReturnType<typeof createConversationService>

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ai-chat-conv-'))
  service = createConversationService(dir)
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('conversationService', () => {
  it('creates and lists conversations sorted by updatedAt desc', async () => {
    const c1 = await service.createConversation()
    await service.saveMessage(c1.id, { id: 'm1', role: 'user', content: 'hi', createdAt: 1 })
    // 等待一瞬,确保 c2.updatedAt 严格大于 c1.updatedAt(避免同毫秒排序不稳定)
    await new Promise((r) => setTimeout(r, 5))
    const c2 = await service.createConversation('第二个')
    const list = await service.listConversations()
    expect(list).toHaveLength(2)
    expect(list[0].id).toBe(c2.id)
    expect(list[1].id).toBe(c1.id)
  })

  it('createConversation defaults title to 新对话', async () => {
    const conv = await service.createConversation()
    expect(conv.title).toBe('新对话')
    expect(conv.messages).toEqual([])
  })

  it('gets a conversation by id', async () => {
    const conv = await service.createConversation('测试')
    const got = await service.getConversation(conv.id)
    expect(got?.title).toBe('测试')
    expect(got?.id).toBe(conv.id)
  })

  it('returns null for missing conversation', async () => {
    expect(await service.getConversation('nope')).toBeNull()
  })

  it('saveMessage appends message and bumps updatedAt', async () => {
    const conv = await service.createConversation()
    await service.saveMessage(conv.id, { id: 'm1', role: 'user', content: '你好', createdAt: 2 })
    const got = await service.getConversation(conv.id)
    expect(got?.messages).toHaveLength(1)
    expect(got?.messages[0].content).toBe('你好')
    expect(got!.updatedAt).toBeGreaterThanOrEqual(conv.updatedAt)
  })

  it('saveMessage throws for unknown conversation', async () => {
    await expect(service.saveMessage('nope', { id: 'm1', role: 'user', content: 'x', createdAt: 1 })).rejects.toThrow()
  })

  it('deletes a conversation', async () => {
    const conv = await service.createConversation()
    await service.deleteConversation(conv.id)
    expect(await service.getConversation(conv.id)).toBeNull()
    expect(await service.listConversations()).toHaveLength(0)
  })
})
