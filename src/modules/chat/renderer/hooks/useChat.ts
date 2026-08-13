import { useCallback } from 'react'
import { useChatStore } from '../store'
import { useConversationStore } from '@modules/conversations/renderer/store'

/** 封装聊天发送/停止逻辑(原 App.tsx 的 handleSend/handleStop)。 */
export function useChat() {
  const setError = useChatStore((s) => s.setError)
  const streamingId = useChatStore((s) => s.streamingId)

  const handleSend = useCallback(
    async (content: string) => {
      const currentId = useConversationStore.getState().currentId
      if (!currentId) return
      setError(null)
      const id = currentId
      await window.api.sendChat(id, content)
      // 发送期间用户可能已切换会话,仅在仍处于该会话时刷新视图
      const convStore = useConversationStore.getState()
      if (convStore.currentId === id) {
        convStore.setCurrent(await window.api.getConversation(id))
      }
      await convStore.refreshList()
    },
    [setError]
  )

  const handleStop = useCallback(async () => {
    if (streamingId) await window.api.cancelChat(streamingId)
  }, [streamingId])

  return { handleSend, handleStop }
}
