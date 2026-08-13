import { describe, expect, it, vi } from 'vitest'

const { handlers } = vi.hoisted(() => ({ handlers: {} as Record<string, (...args: unknown[]) => unknown> }))

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, fn: (...args: unknown[]) => unknown) => {
      handlers[channel] = fn
    }
  }
}))

import { registerAllIpc } from '../../src/main/registerAllIpc'
import type { ConversationService } from '../../src/modules/conversations/main/services/conversation.service'
import type { TemplateService } from '../../src/modules/templates/main/services/template.service'
import type { WorldBookService } from '../../src/modules/world-books/main/services/worldBook.service'
import type { SettingsService } from '../../src/modules/settings/main/services/settings.service'

function fakeConversations(): ConversationService {
  return {
    listConversations: vi.fn(),
    createConversation: vi.fn(),
    getConversation: vi.fn(),
    deleteConversation: vi.fn(),
    saveMessage: vi.fn()
  } as unknown as ConversationService
}

function fakeTemplates(): TemplateService {
  return {
    listTemplates: vi.fn(),
    createTemplate: vi.fn(),
    getTemplate: vi.fn(),
    updateTemplate: vi.fn(),
    deleteTemplate: vi.fn()
  } as unknown as TemplateService
}

function fakeWorldBooks(): WorldBookService {
  return {
    listWorldBooks: vi.fn(),
    createWorldBook: vi.fn(),
    getWorldBook: vi.fn(),
    updateWorldBook: vi.fn(),
    deleteWorldBook: vi.fn()
  } as unknown as WorldBookService
}

function fakeSettings(): SettingsService {
  return {
    loadConfig: vi.fn(),
    saveConfig: vi.fn(),
    loadLogConfig: vi.fn(),
    saveLogConfig: vi.fn()
  } as unknown as SettingsService
}

function fakeDeps() {
  return {
    conversations: fakeConversations(),
    templates: fakeTemplates(),
    worldBooks: fakeWorldBooks(),
    settings: fakeSettings(),
    stream: vi.fn() as never
  }
}

describe('ipc registration', () => {
  it('registers all conversation/settings channels', () => {
    registerAllIpc(fakeDeps())
    for (const ch of ['conversations:list', 'conversations:create', 'conversations:get', 'conversations:delete', 'settings:get', 'settings:set']) {
      expect(handlers[ch]).toBeTypeOf('function')
    }
  })

  it('registers all template channels', () => {
    registerAllIpc(fakeDeps())
    for (const ch of ['templates:list', 'templates:get', 'templates:create', 'templates:update', 'templates:delete', 'templates:setActive', 'templates:getActive']) {
      expect(handlers[ch]).toBeTypeOf('function')
    }
  })

  it('registers all worldbook channels', () => {
    registerAllIpc(fakeDeps())
    for (const ch of ['worldbooks:list', 'worldbooks:get', 'worldbooks:create', 'worldbooks:update', 'worldbooks:delete', 'worldbooks:setActive', 'worldbooks:getActive']) {
      expect(handlers[ch]).toBeTypeOf('function')
    }
  })

  it('registers all logConfig channels', () => {
    registerAllIpc(fakeDeps())
    expect(handlers['logConfig:get']).toBeTypeOf('function')
    expect(handlers['logConfig:save']).toBeTypeOf('function')
  })

  it('registers chat:send and chat:cancel channels', () => {
    registerAllIpc(fakeDeps())
    expect(handlers['chat:send']).toBeTypeOf('function')
    expect(handlers['chat:cancel']).toBeTypeOf('function')
  })
})
