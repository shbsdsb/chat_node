import { describe, expect, it, vi } from 'vitest'

const { handlers } = vi.hoisted(() => ({ handlers: {} as Record<string, (...args: unknown[]) => unknown> }))

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, fn: (...args: unknown[]) => unknown) => {
      handlers[channel] = fn
    }
  }
}))

import { registerTemplatesIpc } from '../../src/modules/templates/main/ipc/template.handler'
import type { TemplateService } from '../../src/modules/templates/main/services/template.service'
import type { SettingsService } from '../../src/modules/settings/main/services/settings.service'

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

function fakeSettings(overrides: Partial<Pick<SettingsService, 'loadConfig' | 'saveConfig'>> = {}) {
  return {
    loadConfig: vi.fn().mockResolvedValue({ apiKey: '', baseUrl: '', model: '', activeTemplateId: null, activeWorldBookId: null }),
    saveConfig: vi.fn().mockResolvedValue(undefined),
    ...overrides
  }
}

function register(deps: { templates?: Partial<TemplateService>; settings?: Partial<Pick<SettingsService, 'loadConfig' | 'saveConfig'>> } = {}) {
  registerTemplatesIpc({
    templates: fakeTemplates(deps.templates),
    settings: fakeSettings(deps.settings) as unknown as Pick<SettingsService, 'loadConfig' | 'saveConfig'>
  })
}

const validTemplate = {
  id: 't1',
  name: '角色',
  createdAt: 1,
  updatedAt: 1,
  order: ['chat_history', 'user_input', 'character_before', 'character_after', 'system_depth', 'user_depth'],
  entries: []
}

describe('templates ipc', () => {
  it('registers all template channels', () => {
    register()
    for (const ch of ['templates:list', 'templates:get', 'templates:create', 'templates:update', 'templates:delete', 'templates:setActive', 'templates:getActive']) {
      expect(handlers[ch]).toBeTypeOf('function')
    }
  })

  it('update rejects invalid template', async () => {
    register()
    await expect(
      (handlers['templates:update'] as (...a: unknown[]) => unknown)({}, { ...validTemplate, name: '  ' })
    ).rejects.toMatchObject({ code: 'ERR_INVALID_TEMPLATE' })
  })

  it('update persists valid template', async () => {
    const updateTemplate = vi.fn().mockResolvedValue(undefined)
    register({ templates: { updateTemplate } })
    await (handlers['templates:update'] as (...a: unknown[]) => unknown)({}, validTemplate)
    expect(updateTemplate).toHaveBeenCalledWith(validTemplate)
  })

  it('delete clears activeTemplateId when deleting the active template', async () => {
    const loadConfig = vi.fn().mockResolvedValue({ apiKey: '', baseUrl: '', model: '', activeTemplateId: 't1' })
    const saveConfig = vi.fn().mockResolvedValue(undefined)
    const deleteTemplate = vi.fn().mockResolvedValue(undefined)
    register({ templates: { deleteTemplate }, settings: { loadConfig, saveConfig } })
    await (handlers['templates:delete'] as (...a: unknown[]) => unknown)({}, 't1')
    expect(saveConfig).toHaveBeenCalledWith(expect.objectContaining({ activeTemplateId: null }))
    expect(deleteTemplate).toHaveBeenCalledWith('t1')
  })

  it('delete does not clear activeTemplateId when deleting other template', async () => {
    const loadConfig = vi.fn().mockResolvedValue({ apiKey: '', baseUrl: '', model: '', activeTemplateId: 't1' })
    const saveConfig = vi.fn().mockResolvedValue(undefined)
    register({ settings: { loadConfig, saveConfig } })
    await (handlers['templates:delete'] as (...a: unknown[]) => unknown)({}, 't2')
    expect(saveConfig).not.toHaveBeenCalled()
  })

  it('setActive rejects missing template', async () => {
    const getTemplate = vi.fn().mockResolvedValue(null)
    register({ templates: { getTemplate } })
    await expect(
      (handlers['templates:setActive'] as (...a: unknown[]) => unknown)({}, 'nope')
    ).rejects.toMatchObject({ code: 'ERR_NO_TEMPLATE' })
  })

  it('setActive null clears activeTemplateId without lookup', async () => {
    const saveConfig = vi.fn().mockResolvedValue(undefined)
    register({ settings: { saveConfig } })
    await (handlers['templates:setActive'] as (...a: unknown[]) => unknown)({}, null)
    expect(saveConfig).toHaveBeenCalledWith(expect.objectContaining({ activeTemplateId: null }))
  })

  it('getActive returns activeTemplateId from config', async () => {
    const loadConfig = vi.fn().mockResolvedValue({ apiKey: '', baseUrl: '', model: '', activeTemplateId: 't9' })
    register({ settings: { loadConfig } })
    const id = await (handlers['templates:getActive'] as (...a: unknown[]) => unknown)({})
    expect(id).toBe('t9')
  })
})
