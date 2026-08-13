import { registerChatIpc } from '@modules/chat/main/ipc/chat.handler'
import type { ChatDeps } from '@modules/chat/main/ipc/chat.handler'
import { registerConversationIpc } from '@modules/conversations/main/ipc/conversation.handler'
import { registerTemplatesIpc } from '@modules/templates/main/ipc/template.handler'
import { registerWorldBooksIpc } from '@modules/world-books/main/ipc/worldBook.handler'
import { registerSettingsIpc } from '@modules/settings/main/ipc/settings.handler'

/** 依赖注入唯一入口:main/index.ts 组装 service 实例后传入。 */
export type IpcDeps = ChatDeps

export function registerAllIpc(deps: IpcDeps): void {
  registerConversationIpc(deps.conversations)
  registerTemplatesIpc({ templates: deps.templates, settings: deps.settings })
  registerWorldBooksIpc({ worldBooks: deps.worldBooks, settings: deps.settings })
  registerSettingsIpc(deps.settings)
  registerChatIpc(deps)
}
