import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTemplateService } from '../../src/modules/templates/main/services/template.service'

let dir: string
let service: ReturnType<typeof createTemplateService>

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ai-chat-tpl-'))
  service = createTemplateService(dir)
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('templateService', () => {
  it('creates template with default order and empty entries', async () => {
    const t = await service.createTemplate()
    expect(t.name).toBe('新模板')
    expect(t.order).toEqual(['chat_history', 'user_input', 'character_before', 'character_after', 'system_depth', 'user_depth'])
    expect(t.entries).toEqual([])
  })

  it('lists templates sorted by updatedAt desc', async () => {
    const { mkdir, writeFile } = await import('fs/promises')
    await mkdir(join(dir, 'templates'), { recursive: true })
    await writeFile(join(dir, 'templates', 'a.json'), JSON.stringify({ id: 'a', name: '旧模板', createdAt: 1, updatedAt: 1, order: ['chat_history', 'user_input', 'character_before', 'character_after', 'system_depth', 'user_depth'], entries: [] }), 'utf-8')
    await writeFile(join(dir, 'templates', 'b.json'), JSON.stringify({ id: 'b', name: '新模板', createdAt: 1, updatedAt: 2, order: ['chat_history', 'user_input', 'character_before', 'character_after', 'system_depth', 'user_depth'], entries: [] }), 'utf-8')
    const list = await service.listTemplates()
    expect(list).toHaveLength(2)
    expect(list[0].name).toBe('新模板') // updatedAt 2 最新
    expect(list[1].name).toBe('旧模板')
  })

  it('gets template by id and null for missing', async () => {
    const t = await service.createTemplate()
    expect((await service.getTemplate(t.id))?.id).toBe(t.id)
    expect(await service.getTemplate('nope')).toBeNull()
  })

  it('updateTemplate persists full template and bumps updatedAt', async () => {
    const t = await service.createTemplate()
    const next = { ...t, name: '新名字', entries: [{ id: 'e1', role: 'system' as const, content: 'hi', kind: 'text' as const }] }
    await service.updateTemplate(next)
    const got = await service.getTemplate(t.id)
    expect(got?.name).toBe('新名字')
    expect(got?.entries[0].content).toBe('hi')
    expect(got!.updatedAt).toBeGreaterThanOrEqual(t.updatedAt)
  })

  it('deletes a template', async () => {
    const t = await service.createTemplate()
    await service.deleteTemplate(t.id)
    expect(await service.getTemplate(t.id)).toBeNull()
    expect(await service.listTemplates()).toHaveLength(0)
  })

  it('rejects template ids with path separators or traversal', async () => {
    await expect(service.getTemplate('../config')).rejects.toThrow()
    await expect(service.getTemplate('a/b')).rejects.toThrow()
    await expect(service.deleteTemplate('..\\x')).rejects.toThrow()
  })

  it('旧模板读取时自动补齐地址固定条目', async () => {
    // 手工写入一个旧格式模板文件(order 仅含 chat_history/user_input)
    const { mkdir, writeFile } = await import('fs/promises')
    const t = { id: 'old', name: '旧模板', createdAt: 1, updatedAt: 1, order: ['chat_history', 'user_input'], entries: [] }
    await mkdir(join(dir, 'templates'), { recursive: true })
    await writeFile(join(dir, 'templates', 'old.json'), JSON.stringify(t), 'utf-8')
    const got = await service.getTemplate('old')
    expect(got?.order).toContain('system_depth')
    expect(got?.order).toContain('character_before')
  })
})
