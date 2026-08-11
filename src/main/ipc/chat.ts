import { ipcMain } from 'electron'
import type { WebContents } from 'electron'
import type { Storage } from '../services/storage'
import { ChatError, streamChat } from '../services/ai'

export interface ChatDeps {
  storage: Storage
  stream: typeof streamChat
}

const controllers = new Map<string, AbortController>()

export function registerChatIpc(deps: ChatDeps): void {
  ipcMain.handle('chat:send', async (event, conversationId: string, content: string) => {
    const wc = event.sender
    const ac = new AbortController()
    controllers.set(conversationId, ac)
    try {
      await runChat({ ...deps, signal: ac.signal }, wc, conversationId, content)
    } catch (err) {
      const chatErr = err instanceof ChatError ? err : new ChatError('ERR_API', String(err))
      wc.send('chat:error', { conversationId, error: { code: chatErr.code, message: chatErr.message } })
    } finally {
      controllers.delete(conversationId)
    }
  })

  ipcMain.handle('chat:cancel', (_e, conversationId: string) => {
    controllers.get(conversationId)?.abort()
  })
}

export async function runChat(
  deps: ChatDeps & { signal?: AbortSignal },
  wc: WebContents,
  conversationId: string,
  content: string
): Promise<void> {
  const { storage, stream, signal } = deps
  const config = await storage.loadConfig()
  if (!config.apiKey) {
    throw new ChatError('ERR_NO_CONFIG', '未配置 API Key,请先在设置中填写')
  }
  const conversation = await storage.getConversation(conversationId)
  if (!conversation) {
    throw new ChatError('ERR_API', `会话不存在: ${conversationId}`)
  }

  const userMessage = { id: crypto.randomUUID(), role: 'user' as const, content, createdAt: Date.now() }
  await storage.saveMessage(conversationId, userMessage)

  const history = [
    ...conversation.messages.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user' as const, content }
  ]

  const fullText = await stream(
    { apiKey: config.apiKey, baseUrl: config.baseUrl, model: config.model, messages: history, signal },
    (delta) => wc.send('chat:delta', { conversationId, delta })
  )

  const assistantMessage = {
    id: crypto.randomUUID(),
    role: 'assistant' as const,
    content: fullText,
    createdAt: Date.now()
  }
  await storage.saveMessage(conversationId, assistantMessage)
  wc.send('chat:done', { conversationId, fullText })
}
