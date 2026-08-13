export interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  thinking?: string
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

export interface ConversationsApi {
  listConversations(): Promise<ConversationSummary[]>
  createConversation(): Promise<Conversation>
  getConversation(id: string): Promise<Conversation | null>
  deleteConversation(id: string): Promise<void>
}
