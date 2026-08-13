import { typedIpcMain } from '@core/ipc/safeIpc'
import type { ConversationService } from '../services/conversation.service'
import { CONVERSATION_CHANNELS as C } from './conversation.channels'

export function registerConversationIpc(service: ConversationService): void {
  typedIpcMain(C.list, () => service.listConversations())
  typedIpcMain(C.create, () => service.createConversation())
  typedIpcMain(C.get, (_e, id: string) => service.getConversation(id))
  typedIpcMain(C.delete, (_e, id: string) => service.deleteConversation(id))
}
