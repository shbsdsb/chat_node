import { describe, expect, it, vi } from 'vitest'

const { handlers } = vi.hoisted(() => ({ handlers: {} as Record<string, (...a: unknown[]) => unknown> }))

vi.mock('electron', () => ({
  ipcMain: {
    handle: (ch: string, fn: (...a: unknown[]) => unknown) => {
      handlers[ch] = fn
    }
  }
}))

import { registerConversationIpc } from '../../src/modules/conversations/main/ipc/conversation.handler'
import { createConversationService } from '../../src/modules/conversations/main/services/conversation.service'

describe('conversation handler', () => {
  it('registers all channels', () => {
    registerConversationIpc(createConversationService('tmp'))
    for (const ch of ['conversations:list', 'conversations:create', 'conversations:get', 'conversations:delete']) {
      expect(handlers[ch]).toBeTypeOf('function')
    }
  })
})
