import { useEffect, useRef, useState } from 'react'
import Sidebar from '@modules/conversations/renderer/components/Sidebar'
import ChatView from '@modules/chat/renderer/components/ChatView'
import SettingsModal from '@modules/settings/renderer/components/SettingsModal'
import TemplatesView from '@modules/templates/renderer/components/TemplatesView'
import WorldBooksView from '@modules/world-books/renderer/components/WorldBooksView'
import { useConversationStore } from '@modules/conversations/renderer/store'
import { useChatStore } from '@modules/chat/renderer/store'
import { useChat } from '@modules/chat/renderer/hooks/useChat'
import { useTheme } from './useTheme'

export default function App() {
  const { theme, toggleTheme } = useTheme()
  const [showSettings, setShowSettings] = useState(false)
  const [showTemplates, setShowTemplates] = useState(false)
  const [showWorldBooks, setShowWorldBooks] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  const conversations = useConversationStore((s) => s.conversations)
  const currentId = useConversationStore((s) => s.currentId)
  const current = useConversationStore((s) => s.current)
  const setCurrentId = useConversationStore((s) => s.setCurrentId)
  const refreshList = useConversationStore((s) => s.refreshList)
  const loadCurrent = useConversationStore((s) => s.loadCurrent)

  const streaming = useChatStore((s) => s.streaming)
  const thinking = useChatStore((s) => s.thinking)
  const streamingId = useChatStore((s) => s.streamingId)
  const error = useChatStore((s) => s.error)
  const subscribeStream = useChatStore((s) => s.subscribeStream)

  const { handleSend, handleStop } = useChat()

  const initedRef = useRef(false)

  useEffect(() => {
    // React StrictMode 开发模式会双调用 effect,用 ref 去重,避免重复请求与重复日志
    if (initedRef.current) return
    initedRef.current = true
    refreshList()
  }, [refreshList])

  useEffect(() => {
    loadCurrent()
  }, [currentId, loadCurrent])

  useEffect(() => {
    return subscribeStream()
  }, [subscribeStream])

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth > 768) setMobileOpen(false)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const handleNew = async () => {
    const conv = await window.api.createConversation()
    await refreshList()
    setCurrentId(conv.id)
    setMobileOpen(false)
  }

  const handleDelete = async (id: string) => {
    await window.api.deleteConversation(id)
    if (id === currentId) setCurrentId(null)
    await refreshList()
  }

  const handleSelect = (id: string) => {
    setMobileOpen(false)
    setCurrentId(id)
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
        open={mobileOpen}
        onSelect={handleSelect}
        onNew={handleNew}
        onDelete={handleDelete}
        onOpenSettings={() => setShowSettings(true)}
        onOpenTemplates={() => setShowTemplates(true)}
        onOpenWorldBooks={() => setShowWorldBooks(true)}
      />
      <ChatView
        conversation={current}
        streaming={streaming}
        thinking={thinking}
        isStreaming={streamingId === currentId && currentId !== null}
        error={error}
        onSend={handleSend}
        onStop={handleStop}
        onOpenSettings={() => setShowSettings(true)}
        onOpenTemplates={() => setShowTemplates(true)}
        onOpenWorldBooks={() => setShowWorldBooks(true)}
        theme={theme}
        onToggleTheme={toggleTheme}
        onToggleSidebar={() => setMobileOpen((v) => !v)}
      />
      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
      {mobileOpen && <div className="overlay show" onClick={() => setMobileOpen(false)} />}
    </div>
  )
}
