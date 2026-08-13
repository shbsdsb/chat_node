import { ipcRenderer } from 'electron'
import type { ConversationsApi } from '../shared/conversation.types'
import { CONVERSATION_CHANNELS as C } from '../main/ipc/conversation.channels'

export const conversationsApi: ConversationsApi = {
  listConversations: () => ipcRenderer.invoke(C.list),
  createConversation: () => ipcRenderer.invoke(C.create),
  getConversation: (id: string) => ipcRenderer.invoke(C.get, id),
  deleteConversation: (id: string) => ipcRenderer.invoke(C.delete, id)
}
