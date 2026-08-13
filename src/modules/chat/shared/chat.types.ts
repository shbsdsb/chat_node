export interface ChatDeltaPayload {
  conversationId: string
  delta?: string
  thinking?: string
}

export interface ChatDonePayload {
  conversationId: string
  fullText: string
}

export interface ChatErrorPayload {
  conversationId: string
  error: { code: string; message: string }
}

export interface ChatApi {
  sendChat(conversationId: string, content: string): Promise<void>
  cancelChat(conversationId: string): Promise<void>
  onChatDelta(cb: (payload: ChatDeltaPayload) => void): () => void
  onChatDone(cb: (payload: ChatDonePayload) => void): () => void
  onChatError(cb: (payload: ChatErrorPayload) => void): () => void
}
