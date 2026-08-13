import { describe, expect, it, vi } from 'vitest'

const { handlers } = vi.hoisted(() => ({ handlers: {} as Record<string, (...args: unknown[]) => unknown> }))

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, fn: (...args: unknown[]) => unknown) => {
      handlers[channel] = fn
    }
  }
}))

import { registerWorldBooksIpc } from '../../src/modules/world-books/main/ipc/worldBook.handler'
import type { WorldBookService } from '../../src/modules/world-books/main/services/worldBook.service'
import type { SettingsService } from '../../src/modules/settings/main/services/settings.service'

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

function fakeSettings(overrides: Partial<Pick<SettingsService, 'loadConfig' | 'saveConfig'>> = {}) {
  return {
    loadConfig: vi.fn().mockResolvedValue({ apiKey: '', baseUrl: '', model: '', activeTemplateId: null, activeWorldBookId: null }),
    saveConfig: vi.fn().mockResolvedValue(undefined),
    ...overrides
  }
}

function register(deps: { worldBooks?: Partial<WorldBookService>; settings?: Partial<Pick<SettingsService, 'loadConfig' | 'saveConfig'>> } = {}) {
  registerWorldBooksIpc({
    worldBooks: fakeWorldBooks(deps.worldBooks),
    settings: fakeSettings(deps.settings) as unknown as Pick<SettingsService, 'loadConfig' | 'saveConfig'>
  })
}

const validWorldBook = {
  id: 'b1',
  name: '主世界',
  createdAt: 1,
  updatedAt: 1,
  entries: []
}

describe('worldbooks ipc', () => {
  it('registers all worldbook channels', () => {
    register()
    for (const ch of ['worldbooks:list', 'worldbooks:get', 'worldbooks:create', 'worldbooks:update', 'worldbooks:delete', 'worldbooks:setActive', 'worldbooks:getActive']) {
      expect(handlers[ch]).toBeTypeOf('function')
    }
  })

  it('update rejects invalid world book', async () => {
    register()
    await expect(
      (handlers['worldbooks:update'] as (...a: unknown[]) => unknown)({}, { ...validWorldBook, name: '  ' })
    ).rejects.toMatchObject({ code: 'ERR_INVALID_WORLD_BOOK' })
  })

  it('update persists valid world book', async () => {
    const updateWorldBook = vi.fn().mockResolvedValue(undefined)
    register({ worldBooks: { updateWorldBook } })
    await (handlers['worldbooks:update'] as (...a: unknown[]) => unknown)({}, validWorldBook)
    expect(updateWorldBook).toHaveBeenCalledWith(validWorldBook)
  })

  it('delete clears activeWorldBookId when deleting the active world book', async () => {
    const loadConfig = vi.fn().mockResolvedValue({ apiKey: '', baseUrl: '', model: '', activeTemplateId: null, activeWorldBookId: 'b1' })
    const saveConfig = vi.fn().mockResolvedValue(undefined)
    const deleteWorldBook = vi.fn().mockResolvedValue(undefined)
    register({ worldBooks: { deleteWorldBook }, settings: { loadConfig, saveConfig } })
    await (handlers['worldbooks:delete'] as (...a: unknown[]) => unknown)({}, 'b1')
    expect(saveConfig).toHaveBeenCalledWith(expect.objectContaining({ activeWorldBookId: null }))
    expect(deleteWorldBook).toHaveBeenCalledWith('b1')
  })

  it('setActive rejects missing world book', async () => {
    const getWorldBook = vi.fn().mockResolvedValue(null)
    register({ worldBooks: { getWorldBook } })
    await expect(
      (handlers['worldbooks:setActive'] as (...a: unknown[]) => unknown)({}, 'nope')
    ).rejects.toMatchObject({ code: 'ERR_NO_WORLD_BOOK' })
  })

  it('setActive null clears activeWorldBookId without lookup', async () => {
    const saveConfig = vi.fn().mockResolvedValue(undefined)
    register({ settings: { saveConfig } })
    await (handlers['worldbooks:setActive'] as (...a: unknown[]) => unknown)({}, null)
    expect(saveConfig).toHaveBeenCalledWith(expect.objectContaining({ activeWorldBookId: null }))
  })

  it('getActive returns activeWorldBookId from config', async () => {
    const loadConfig = vi.fn().mockResolvedValue({ apiKey: '', baseUrl: '', model: '', activeTemplateId: null, activeWorldBookId: 'b9' })
    register({ settings: { loadConfig } })
    const id = await (handlers['worldbooks:getActive'] as (...a: unknown[]) => unknown)({})
    expect(id).toBe('b9')
  })
})
