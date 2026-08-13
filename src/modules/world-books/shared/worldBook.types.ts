export type WorldBookAddress = 'character_before' | 'character_after' | 'system_depth' | 'user_depth'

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

export interface WorldBooksApi {
  listWorldBooks(): Promise<WorldBookSummary[]>
  getWorldBook(id: string): Promise<WorldBook | null>
  createWorldBook(): Promise<WorldBook>
  updateWorldBook(worldBook: WorldBook): Promise<void>
  deleteWorldBook(id: string): Promise<void>
  setActiveWorldBook(id: string | null): Promise<void>
  getActiveWorldBook(): Promise<string | null>
}
