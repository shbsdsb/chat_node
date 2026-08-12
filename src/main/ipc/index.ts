import type { Storage } from '../services/storage'
import { registerConversationIpc } from './conversations'
import { registerSettingsIpc } from './settings'
import { registerChatIpc } from './chat'
import { registerTemplatesIpc } from './templates'
import { registerWorldBooksIpc } from './worldbooks'
import { streamChat } from '../services/ai'

export function registerIpcHandlers(storage: Storage): void {
  registerConversationIpc(storage)
  registerSettingsIpc(storage)
  registerChatIpc({ storage, stream: streamChat })
  registerTemplatesIpc(storage)
  registerWorldBooksIpc(storage)
}
