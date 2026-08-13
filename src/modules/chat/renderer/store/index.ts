import { create } from 'zustand'
import { useConversationStore } from '@modules/conversations/renderer/store'

// 流式累积缓冲:按会话隔离,多会话并发各自独立,互不污染/截断
// 非响应式内部缓冲(不触发渲染);导出便于测试清理
export const streamingBuf: Record<string, string> = {}

interface ChatState {
  streaming: string
  streamingId: string | null
  error: string | null
  setStreaming: (text: string) => void
  setStreamingId: (id: string | null) => void
  setError: (err: string | null) => void
  /** 订阅 chat:delta/done/error 事件;返回取消订阅函数。 */
  subscribeStream: () => () => void
}

export const useChatStore = create<ChatState>((set) => ({
  streaming: '',
  streamingId: null,
  error: null,
  setStreaming: (text) => set({ streaming: text }),
  setStreamingId: (id) => set({ streamingId: id }),
  setError: (err) => set({ error: err }),
  subscribeStream: () => {
    // 判断基准为「当前选中的会话」(与重构前 App.tsx 的 currentIdRef 语义一致),
    // 而非自身 streamingId —— streamingId 初始为 null 且由 delta 到达时主动置位,
    // 用自身作基准会形成死锁导致流式 UI 永不激活(重构回归,已由 chat.store.test.ts 覆盖)
    const currentId = () => useConversationStore.getState().currentId

    const offDelta = window.api.onChatDelta(({ conversationId, delta }) => {
      streamingBuf[conversationId] = (streamingBuf[conversationId] ?? '') + delta
      if (conversationId === currentId()) {
        set({ streamingId: conversationId, streaming: streamingBuf[conversationId] })
      }
    })
    const offDone = window.api.onChatDone(({ conversationId }) => {
      delete streamingBuf[conversationId]
      if (conversationId === currentId()) {
        set({ streaming: '', streamingId: null })
      }
      // 视图与列表刷新由 handleSend 统一负责(sendChat 完成后执行),避免重复请求与重复日志
    })
    const offError = window.api.onChatError(({ conversationId, error: e }) => {
      delete streamingBuf[conversationId]
      if (conversationId === currentId()) {
        set({ streaming: '', streamingId: null })
        if (e.code !== 'ERR_CANCELLED') set({ error: e.message })
      }
      // 列表刷新由 handleSend 统一负责(sendChat 正常 resolve,错误经 chat:error 事件推送)
    })
    return () => {
      offDelta()
      offDone()
      offError()
    }
  }
}))
