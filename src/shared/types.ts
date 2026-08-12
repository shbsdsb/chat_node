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
  activeTemplateId: string | null
  activeWorldBookId: string | null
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

export type WorldBookAddress = 'character_before' | 'character_after' | 'system_depth' | 'user_depth'

export type FixedEntryId = 'chat_history' | 'user_input' | WorldBookAddress

export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'fatal'

export interface LogConfig {
  level: LogLevel
  apiInfo: {
    accessDetails: boolean // 是否输出端点(model/baseUrl)
    prompt: boolean // 是否输出温度/重复度/最大token/组合后的提示词
  }
}

export interface WorldBookEntry {
  id: string
  name: string
  address: WorldBookAddress
  order: number
  mode: 'constant' | 'trigger'
  triggerKeywords: string[]
  excludeKeywords: string[]
  content: string
}

export interface WorldBook {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  entries: WorldBookEntry[]
}

export interface WorldBookSummary {
  id: string
  name: string
  updatedAt: number
}

export type PromptRole = 'system' | 'user' | 'assistant'

export interface PromptEntry {
  id: string            // 文本条目唯一 id
  role: PromptRole
  content: string
  kind: 'text'
}

export interface PromptTemplate {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  // 有序引用:文本条目以 id 引用 entries,固定条目以 FixedEntryId 出现
  order: (string | FixedEntryId)[]
  entries: PromptEntry[]
}

export interface PromptTemplateSummary {
  id: string
  name: string
  updatedAt: number
}

export interface Api {
  listConversations(): Promise<ConversationSummary[]>
  createConversation(): Promise<Conversation>
  getConversation(id: string): Promise<Conversation | null>
  deleteConversation(id: string): Promise<void>
  listTemplates(): Promise<PromptTemplateSummary[]>
  getTemplate(id: string): Promise<PromptTemplate | null>
  createTemplate(): Promise<PromptTemplate>
  updateTemplate(template: PromptTemplate): Promise<void>
  deleteTemplate(id: string): Promise<void>
  setActiveTemplate(id: string | null): Promise<void>
  getActiveTemplate(): Promise<string | null>
  listWorldBooks(): Promise<WorldBookSummary[]>
  getWorldBook(id: string): Promise<WorldBook | null>
  createWorldBook(): Promise<WorldBook>
  updateWorldBook(worldBook: WorldBook): Promise<void>
  deleteWorldBook(id: string): Promise<void>
  setActiveWorldBook(id: string | null): Promise<void>
  getActiveWorldBook(): Promise<string | null>
  getLogConfig(): Promise<LogConfig>
  saveLogConfig(config: LogConfig): Promise<void>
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
