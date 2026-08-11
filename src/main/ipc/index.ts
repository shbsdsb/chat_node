import type { Storage } from '../services/storage'
import { registerConversationIpc } from './conversations'
import { registerSettingsIpc } from './settings'
import { registerChatIpc } from './chat'
import { streamChat } from '../services/ai'

export function registerIpcHandlers(storage: Storage): void {
  registerConversationIpc(storage)
  registerSettingsIpc(storage)
  registerChatIpc({ storage, stream: streamChat })
}
