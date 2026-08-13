import { create } from 'zustand'
import type { Conversation, ConversationSummary } from '../../shared/conversation.types'

interface ConversationState {
  conversations: ConversationSummary[]
  currentId: string | null
  current: Conversation | null
  setConversations: (list: ConversationSummary[]) => void
  setCurrentId: (id: string | null) => void
  setCurrent: (conv: Conversation | null) => void
  refreshList: () => Promise<void>
  loadCurrent: () => Promise<void>
}

export const useConversationStore = create<ConversationState>((set, get) => ({
  conversations: [],
  currentId: null,
  current: null,
  setConversations: (list) => set({ conversations: list }),
  setCurrentId: (id) => set({ currentId: id }),
  setCurrent: (conv) => set({ current: conv }),
  refreshList: async () => {
    set({ conversations: await window.api.listConversations() })
  },
  loadCurrent: async () => {
    const id = get().currentId
    if (id) set({ current: await window.api.getConversation(id) })
    else set({ current: null })
  }
}))
