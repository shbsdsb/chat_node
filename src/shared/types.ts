/**
 * 主进程 / preload / 渲染进程共享的类型定义。
 * 统一从这里导入,避免目录解析歧义。
 */

export interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: number
}

export interface Conversation {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  messages: Message[]
}

export interface ConversationSummary {
  id: string
  title: string
  createdAt: number
  updatedAt: number
}

export interface AppConfig {
  apiKey: string
  baseUrl: string
  model: string
}

export interface ChatDeltaPayload {
  conversationId: string
  delta: string
}

export interface ChatDonePayload {
  conversationId: string
  fullText: string
}

export interface ChatErrorPayload {
  conversationId: string
  error: { code: string; message: string }
}

export interface Api {
  listConversations(): Promise<ConversationSummary[]>
  createConversation(): Promise<Conversation>
  getConversation(id: string): Promise<Conversation | null>
  deleteConversation(id: string): Promise<void>
  sendChat(conversationId: string, content: string): Promise<void>
  cancelChat(conversationId: string): Promise<void>
  getSettings(): Promise<AppConfig>
  saveSettings(config: AppConfig): Promise<void>
  onChatDelta(cb: (payload: ChatDeltaPayload) => void): () => void
  onChatDone(cb: (payload: ChatDonePayload) => void): () => void
  onChatError(cb: (payload: ChatErrorPayload) => void): () => void
}

declare global {
  interface Window {
    api: Api
  }
}
