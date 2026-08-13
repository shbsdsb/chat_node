import type { WorldBookAddress } from '@modules/world-books/shared/worldBook.types'

export type PromptRole = 'system' | 'user' | 'assistant'

export interface PromptEntry {
  id: string
  role: PromptRole
  content: string
  kind: 'text'
}

export type FixedEntryId = 'chat_history' | 'user_input' | WorldBookAddress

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

export interface TemplatesApi {
  listTemplates(): Promise<PromptTemplateSummary[]>
  getTemplate(id: string): Promise<PromptTemplate | null>
  createTemplate(): Promise<PromptTemplate>
  updateTemplate(template: PromptTemplate): Promise<void>
  deleteTemplate(id: string): Promise<void>
  setActiveTemplate(id: string | null): Promise<void>
  getActiveTemplate(): Promise<string | null>
}
