import { describe, expect, it, vi } from 'vitest'

const { handlers } = vi.hoisted(() => ({ handlers: {} as Record<string, (...args: unknown[]) => unknown> }))

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, fn: (...args: unknown[]) => unknown) => {
      handlers[channel] = fn
    }
  }
}))

import { registerConversationIpc } from './conversations'
import { registerSettingsIpc } from './settings'
import { registerChatIpc } from './chat'
import { registerTemplatesIpc } from './templates'
import { registerWorldBooksIpc } from './worldbooks'
import type { Storage } from '../services/storage'

function fakeStorage(): Storage {
  return {
    listConversations: vi.fn(),
    createConversation: vi.fn(),
    getConversation: vi.fn(),
    deleteConversation: vi.fn(),
    saveMessage: vi.fn(),
    loadConfig: vi.fn(),
    saveConfig: vi.fn(),
    listTemplates: vi.fn(),
    createTemplate: vi.fn(),
    getTemplate: vi.fn(),
    updateTemplate: vi.fn(),
    deleteTemplate: vi.fn(),
    listWorldBooks: vi.fn(),
    createWorldBook: vi.fn(),
    getWorldBook: vi.fn(),
    updateWorldBook: vi.fn(),
    deleteWorldBook: vi.fn(),
    loadLogConfig: vi.fn(),
    saveLogConfig: vi.fn()
  } as unknown as Storage
}

describe('ipc registration', () => {
  it('registers all conversation/settings channels', () => {
    registerConversationIpc(fakeStorage())
    registerSettingsIpc(fakeStorage())
    for (const ch of ['conversations:list', 'conversations:create', 'conversations:get', 'conversations:delete', 'settings:get', 'settings:set']) {
      expect(handlers[ch]).toBeTypeOf('function')
    }
  })

  it('registers all template channels', () => {
    registerTemplatesIpc(fakeStorage())
    for (const ch of ['templates:list', 'templates:get', 'templates:create', 'templates:update', 'templates:delete', 'templates:setActive', 'templates:getActive']) {
      expect(handlers[ch]).toBeTypeOf('function')
    }
  })

  it('registers all worldbook channels', () => {
    registerWorldBooksIpc(fakeStorage())
    for (const ch of ['worldbooks:list', 'worldbooks:get', 'worldbooks:create', 'worldbooks:update', 'worldbooks:delete', 'worldbooks:setActive', 'worldbooks:getActive']) {
      expect(handlers[ch]).toBeTypeOf('function')
    }
  })

  it('registers all logConfig channels', () => {
    registerSettingsIpc(fakeStorage())
    expect(handlers['logConfig:get']).toBeTypeOf('function')
    expect(handlers['logConfig:save']).toBeTypeOf('function')
  })

  it('registers chat:send and chat:cancel channels', () => {
    const storage = fakeStorage()
    registerChatIpc({ storage, stream: vi.fn() as never })
    expect(handlers['chat:send']).toBeTypeOf('function')
    expect(handlers['chat:cancel']).toBeTypeOf('function')
  })
})
