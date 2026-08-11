import { useCallback, useEffect, useRef, useState } from 'react'
import Sidebar from './components/Sidebar'
import ChatView from './components/ChatView'
import SettingsModal from './components/SettingsModal'
import type { Conversation, ConversationSummary } from '../../shared/types'

export default function App() {
  const [conversations, setConversations] = useState<ConversationSummary[]>([])
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [current, setCurrent] = useState<Conversation | null>(null)
  const [streaming, setStreaming] = useState('')
  const [streamingId, setStreamingId] = useState<string | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const streamingRef = useRef<{ id: string; text: string } | null>(null)
  const currentIdRef = useRef<string | null>(null)

  const refreshList = useCallback(async () => {
    setConversations(await window.api.listConversations())
  }, [])

  useEffect(() => {
    currentIdRef.current = currentId
  }, [currentId])

  useEffect(() => {
    refreshList()
  }, [refreshList])

  useEffect(() => {
    if (currentId) {
      window.api.getConversation(currentId).then(setCurrent)
    } else {
      setCurrent(null)
    }
  }, [currentId])

  useEffect(() => {
    const offDelta = window.api.onChatDelta(({ conversationId, delta }) => {
      // 按会话隔离流式累积:切换会话后各自独立,互不污染
      if (streamingRef.current?.id !== conversationId) {
        streamingRef.current = { id: conversationId, text: '' }
      }
      streamingRef.current.text += delta
      // 只渲染当前会话的流式增量
      if (conversationId === currentIdRef.current) {
        setStreamingId(conversationId)
        setStreaming(streamingRef.current.text)
      }
    })
    const offDone = window.api.onChatDone(async ({ conversationId }) => {
      if (streamingRef.current?.id === conversationId) {
        streamingRef.current = null
      }
      if (conversationId === currentIdRef.current) {
        setStreaming('')
        setStreamingId(null)
        setCurrent(await window.api.getConversation(conversationId))
      }
      refreshList()
    })
    const offError = window.api.onChatError(({ conversationId, error: e }) => {
      if (streamingRef.current?.id === conversationId) {
        streamingRef.current = null
      }
      if (conversationId === currentIdRef.current) {
        setStreaming('')
        setStreamingId(null)
        if (e.code !== 'ERR_CANCELLED') setError(e.message)
      }
      refreshList()
    })
    return () => {
      offDelta()
      offDone()
      offError()
    }
  }, [refreshList])

  const handleNew = async () => {
    const conv = await window.api.createConversation()
    await refreshList()
    setCurrentId(conv.id)
  }

  const handleDelete = async (id: string) => {
    await window.api.deleteConversation(id)
    if (id === currentId) setCurrentId(null)
    await refreshList()
  }

  const handleSend = async (content: string) => {
    if (!currentId) return
    setError(null)
    const id = currentId
    await window.api.sendChat(id, content)
    // 发送期间用户可能已切换会话,仅在仍处于该会话时刷新视图
    if (currentIdRef.current === id) {
      setCurrent(await window.api.getConversation(id))
    }
    await refreshList()
  }

  const handleStop = async () => {
    if (streamingId) await window.api.cancelChat(streamingId)
  }

  return (
    <div className="app">
      <Sidebar
        conversations={conversations}
        currentId={currentId}
        onSelect={setCurrentId}
        onNew={handleNew}
        onDelete={handleDelete}
        onOpenSettings={() => setShowSettings(true)}
      />
      <ChatView
        conversation={current}
        streaming={streaming}
        isStreaming={streamingId === currentId && currentId !== null}
        error={error}
        onSend={handleSend}
        onStop={handleStop}
        onOpenSettings={() => setShowSettings(true)}
      />
      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
    </div>
  )
}
