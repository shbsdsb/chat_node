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
import type { Storage } from '../services/storage'

function fakeStorage(): Storage {
  return {
    listConversations: vi.fn(),
    createConversation: vi.fn(),
    getConversation: vi.fn(),
    deleteConversation: vi.fn(),
    saveMessage: vi.fn(),
    loadConfig: vi.fn(),
    saveConfig: vi.fn()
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

  it('registers chat:send and chat:cancel channels', () => {
    const storage = fakeStorage()
    registerChatIpc({ storage, stream: vi.fn() as never })
    expect(handlers['chat:send']).toBeTypeOf('function')
    expect(handlers['chat:cancel']).toBeTypeOf('function')
  })
})
