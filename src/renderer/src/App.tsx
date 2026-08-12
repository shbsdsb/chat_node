import { useCallback, useEffect, useRef, useState } from 'react'
import Sidebar from './components/Sidebar'
import ChatView from './components/ChatView'
import SettingsModal from './components/SettingsModal'
import TemplatesView from './components/TemplatesView'
import WorldBooksView from './components/WorldBooksView'
import type { Conversation, ConversationSummary } from '../../shared/types'

export default function App() {
  const [conversations, setConversations] = useState<ConversationSummary[]>([])
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [current, setCurrent] = useState<Conversation | null>(null)
  const [streaming, setStreaming] = useState('')
  const [streamingId, setStreamingId] = useState<string | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [showTemplates, setShowTemplates] = useState(false)
  const [showWorldBooks, setShowWorldBooks] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const streamingRef = useRef<Record<string, string>>({})
  const currentIdRef = useRef<string | null>(null)
  const initedRef = useRef(false)

  const refreshList = useCallback(async () => {
    setConversations(await window.api.listConversations())
  }, [])

  useEffect(() => {
    currentIdRef.current = currentId
  }, [currentId])

  useEffect(() => {
    // React StrictMode 开发模式会双调用 effect,用 ref 去重,避免重复请求与重复日志
    if (initedRef.current) return
    initedRef.current = true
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
      // 按会话隔离流式累积:多会话并发各自独立,互不污染/截断
      streamingRef.current[conversationId] = (streamingRef.current[conversationId] ?? '') + delta
      if (conversationId === currentIdRef.current) {
        setStreamingId(conversationId)
        setStreaming(streamingRef.current[conversationId])
      }
    })
    const offDone = window.api.onChatDone(({ conversationId }) => {
      delete streamingRef.current[conversationId]
      if (conversationId === currentIdRef.current) {
        setStreaming('')
        setStreamingId(null)
      }
      // 视图与列表刷新由 handleSend 统一负责(sendChat 完成后执行),避免重复请求与重复日志
    })
    const offError = window.api.onChatError(({ conversationId, error: e }) => {
      delete streamingRef.current[conversationId]
      if (conversationId === currentIdRef.current) {
        setStreaming('')
        setStreamingId(null)
        if (e.code !== 'ERR_CANCELLED') setError(e.message)
      }
      // 列表刷新由 handleSend 统一负责(sendChat 正常 resolve,错误经 chat:error 事件推送)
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

  if (showTemplates) {
    return <TemplatesView onClose={() => setShowTemplates(false)} />
  }
  if (showWorldBooks) {
    return <WorldBooksView onClose={() => setShowWorldBooks(false)} />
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
        onOpenTemplates={() => setShowTemplates(true)}
        onOpenWorldBooks={() => setShowWorldBooks(true)}
      />
      <ChatView
        conversation={current}
        streaming={streaming}
        isStreaming={streamingId === currentId && currentId !== null}
        error={error}
        onSend={handleSend}
        onStop={handleStop}
        onOpenSettings={() => setShowSettings(true)}
        onOpenTemplates={() => setShowTemplates(true)}
        onOpenWorldBooks={() => setShowWorldBooks(true)}
      />
      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
    </div>
  )
}
