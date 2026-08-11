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
  const streamingRef = useRef('')

  const refreshList = useCallback(async () => {
    setConversations(await window.api.listConversations())
  }, [])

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
      setStreamingId(conversationId)
      streamingRef.current += delta
      setStreaming(streamingRef.current)
    })
    const offDone = window.api.onChatDone(async ({ conversationId, fullText }) => {
      streamingRef.current = ''
      setStreaming('')
      setStreamingId(null)
      if (conversationId === currentId) {
        setCurrent(await window.api.getConversation(conversationId))
      }
      refreshList()
    })
    const offError = window.api.onChatError(({ conversationId, error: e }) => {
      streamingRef.current = ''
      setStreaming('')
      setStreamingId(null)
      if (e.code !== 'ERR_CANCELLED') setError(e.message)
      refreshList()
    })
    return () => {
      offDelta()
      offDone()
      offError()
    }
  }, [currentId, refreshList])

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
    setCurrent(await window.api.getConversation(id))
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
