import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createWorldBookService } from '../../src/modules/world-books/main/services/worldBook.service'

let dir: string
let service: ReturnType<typeof createWorldBookService>

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ai-chat-wb-'))
  service = createWorldBookService(dir)
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('worldBookService', () => {
  it('creates world book with default name and empty entries', async () => {
    const wb = await service.createWorldBook()
    expect(wb.name).toBe('新世界书')
    expect(wb.entries).toEqual([])
  })

  it('lists world books sorted by updatedAt desc', async () => {
    const { mkdir, writeFile } = await import('fs/promises')
    await mkdir(join(dir, 'worldbooks'), { recursive: true })
    await writeFile(join(dir, 'worldbooks', 'a.json'), JSON.stringify({ id: 'a', name: '旧世界书', createdAt: 1, updatedAt: 1, entries: [] }), 'utf-8')
    await writeFile(join(dir, 'worldbooks', 'b.json'), JSON.stringify({ id: 'b', name: '新世界书', createdAt: 1, updatedAt: 2, entries: [] }), 'utf-8')
    const list = await service.listWorldBooks()
    expect(list).toHaveLength(2)
    expect(list[0].name).toBe('新世界书') // updatedAt 2 最新
    expect(list[1].name).toBe('旧世界书')
  })

  it('gets world book by id and null for missing', async () => {
    const wb = await service.createWorldBook()
    expect((await service.getWorldBook(wb.id))?.id).toBe(wb.id)
    expect(await service.getWorldBook('nope')).toBeNull()
  })

  it('updateWorldBook persists entries and bumps updatedAt', async () => {
    const wb = await service.createWorldBook()
    const next = {
      ...wb,
      entries: [{ id: 'e1', name: '城市', address: 'system_depth' as const, order: 0, mode: 'constant' as const, triggerKeywords: [], excludeKeywords: [], content: 'hi' }]
    }
    await service.updateWorldBook(next)
    const got = await service.getWorldBook(wb.id)
    expect(got?.entries[0].content).toBe('hi')
    expect(got!.updatedAt).toBeGreaterThanOrEqual(wb.updatedAt)
  })

  it('deletes a world book', async () => {
    const wb = await service.createWorldBook()
    await service.deleteWorldBook(wb.id)
    expect(await service.getWorldBook(wb.id)).toBeNull()
    expect(await service.listWorldBooks()).toHaveLength(0)
  })

  it('rejects world book ids with path separators or traversal', async () => {
    await expect(service.getWorldBook('../config')).rejects.toThrow()
    await expect(service.getWorldBook('a/b')).rejects.toThrow()
    await expect(service.deleteWorldBook('..\\x')).rejects.toThrow()
  })
})
