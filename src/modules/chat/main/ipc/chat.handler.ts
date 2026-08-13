import type { WebContents } from 'electron'
import { typedIpcMain } from '@core/ipc/safeIpc'
import { log } from '@core/logger/logger.service'
import { ChatError, streamChat } from '../services/ai.service'
import { buildMessages } from '../services/promptEngine.service'
import type { ConversationService } from '@modules/conversations/main/services/conversation.service'
import type { TemplateService } from '@modules/templates/main/services/template.service'
import type { WorldBookService } from '@modules/world-books/main/services/worldBook.service'
import type { SettingsService } from '@modules/settings/main/services/settings.service'
import { CHAT_CHANNELS as C } from './chat.channels'

export interface ChatDeps {
  conversations: ConversationService
  templates: TemplateService
  worldBooks: WorldBookService
  settings: SettingsService
  stream: typeof streamChat
}

const controllers = new Map<string, AbortController>()

export function registerChatIpc(deps: ChatDeps): void {
  typedIpcMain(C.send, async (event, conversationId: string, content: string) => {
    // 入口日志必须先于一切业务逻辑(读配置/读模板/存消息),便于按时间线排查
    log('info', 'POST', '前端', '后端', `接收请求 conversation=${conversationId}`)
    const wc = event.sender
    const ac = new AbortController()
    controllers.set(conversationId, ac)
    try {
      await runChat({ ...deps, signal: ac.signal }, wc, conversationId, content)
    } catch (err) {
      const chatErr = err instanceof ChatError ? err : new ChatError('ERR_API', String(err))
      log('info', '500', '后端', '前端', `错误 ${chatErr.code} ${chatErr.message}`)
      wc.send(C.error, { conversationId, error: { code: chatErr.code, message: chatErr.message } })
    } finally {
      controllers.delete(conversationId)
    }
  })

  typedIpcMain(C.cancel, (_e, conversationId: string) => {
    log('info', 'POST', '前端', '后端', `取消会话 ${conversationId}`)
    controllers.get(conversationId)?.abort()
  })
}

export async function runChat(
  deps: ChatDeps & { signal?: AbortSignal },
  wc: WebContents,
  conversationId: string,
  content: string
): Promise<void> {
  const { conversations, templates, worldBooks, settings, stream, signal } = deps
  const config = await settings.loadConfig()
  if (!config.apiKey) {
    throw new ChatError('ERR_NO_CONFIG', '未配置 API Key,请先在设置中填写')
  }
  const templateId = config.activeTemplateId
  if (!templateId) {
    throw new ChatError('ERR_NO_TEMPLATE', '请先在模板页创建并激活一个模板')
  }
  const template = await templates.getTemplate(templateId)
  if (!template) {
    throw new ChatError('ERR_NO_TEMPLATE', '激活模板不存在,请重新选择')
  }
  const worldBookId = config.activeWorldBookId
  if (!worldBookId) {
    throw new ChatError('ERR_NO_WORLD_BOOK', '请先在世界书页创建并激活一个世界书')
  }
  const worldBook = await worldBooks.getWorldBook(worldBookId)
  if (!worldBook) {
    throw new ChatError('ERR_NO_WORLD_BOOK', '激活世界书不存在,请重新选择')
  }
  const conversation = await conversations.getConversation(conversationId)
  if (!conversation) {
    throw new ChatError('ERR_API', `会话不存在: ${conversationId}`)
  }

  // 拼接取代旧的「历史 + 本次输入」组装;chat_history 占位符引入历史,user_input 引入本次输入
  // worldBook 展开到 character_before/after、system_depth、user_depth 地址
  // 先校验并拼接(可能抛 ERR_*_TEMPLATE/ERR_*_WORLD_BOOK),成功后再落盘用户消息,避免无效配置留下孤儿消息
  const messages = buildMessages(template, conversation.messages, content, worldBook)
  const userMessage = { id: crypto.randomUUID(), role: 'user' as const, content, createdAt: Date.now() }
  await conversations.saveMessage(conversationId, userMessage)

  const startedAt = Date.now()
  let thinkingText = ''
  const fullText = await stream(
    { apiKey: config.apiKey, baseUrl: config.baseUrl, model: config.model, messages, signal },
    (delta) => wc.send(C.delta, { conversationId, delta }),
    (thinking) => {
      thinkingText += thinking
      wc.send(C.delta, { conversationId, thinking })
    }
  )
  log('info', '200', '后端', '前端', `回复完成 total=${Date.now() - startedAt}ms`)

  const assistantMessage = {
    id: crypto.randomUUID(),
    role: 'assistant' as const,
    content: fullText,
    thinking: thinkingText || undefined,
    createdAt: Date.now()
  }
  await conversations.saveMessage(conversationId, assistantMessage)
  wc.send(C.done, { conversationId, fullText })
}
