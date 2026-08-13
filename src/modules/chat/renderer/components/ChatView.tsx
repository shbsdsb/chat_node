import { FormEvent, useRef, useState } from 'react'
import type { Conversation } from '@modules/conversations/shared/conversation.types'

interface Props {
  conversation: Conversation | null
  streaming: string
  thinking: string
  isStreaming: boolean
  error: string | null
  theme: 'light' | 'dark'
  onToggleTheme: () => void
  onSend: (content: string) => void
  onStop: () => void
  onOpenSettings: () => void
  onOpenTemplates: () => void
  onOpenWorldBooks: () => void
  onToggleSidebar?: () => void
}

function ThinkingBlock({ text }: { text: string }) {
  const [open, setOpen] = useState(true)
  return (
    <div className="thinking-block">
      <button type="button" className="thinking-toggle" onClick={() => setOpen((v) => !v)}>
        <span className="thinking-title">思考过程</span>
        <span className="thinking-arrow">{open ? '▾' : '▸'}</span>
      </button>
      {open && <div className="thinking-content">{text}</div>}
    </div>
  )
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

export default function ChatView({ conversation, streaming, thinking, isStreaming, error, theme, onToggleTheme, onSend, onStop, onOpenSettings, onOpenTemplates, onOpenWorldBooks, onToggleSidebar }: Props) {
  const [input, setInput] = useState('')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const messages = conversation?.messages ?? []

  const autoResize = (el: HTMLTextAreaElement) => {
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 200) + 'px'
  }

  const send = () => {
    const text = input.trim()
    if (!text || isStreaming) return
    onSend(text)
    setInput('')
    if (textareaRef.current) autoResize(textareaRef.current)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    send()
  }

  return (
    <main className="chat-area">
      <header className="chat-header">
        <button className="btn-menu" type="button" aria-label="切换侧边栏" onClick={onToggleSidebar}>
          ☰
        </button>
        <h1 className="chat-title">{conversation?.title ?? '新对话'}</h1>
        <div className="header-actions">
          <button className="icon-btn" type="button" aria-label="切换主题" onClick={onToggleTheme}>
            {theme === 'dark' ? (
              <svg viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="5" />
                <line x1="12" y1="1" x2="12" y2="3" />
                <line x1="12" y1="21" x2="12" y2="23" />
                <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
                <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                <line x1="1" y1="12" x2="3" y2="12" />
                <line x1="21" y1="12" x2="23" y2="12" />
                <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
                <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            )}
          </button>
        </div>
      </header>

      <div className="messages-container">
        {messages.length === 0 && !isStreaming && <div className="empty">开始一段新对话吧</div>}
        {messages.map((m) => (
          <div key={m.id} className={`message-row ${m.role === 'user' ? 'right' : 'left'}`}>
            <div className="bubble-wrapper">
              {m.role === 'assistant' && m.thinking ? <ThinkingBlock text={m.thinking} /> : null}
              <div className={`bubble ${m.role === 'user' ? 'right' : 'left'}`}>{m.content}</div>
              <div className="timestamp">{formatTime(m.createdAt)}</div>
            </div>
          </div>
        ))}
        {isStreaming && !streaming && !thinking && (
          <div className="message-row left">
            <div className="typing-indicator">
              <span />
              <span />
              <span />
            </div>
          </div>
        )}
        {isStreaming && (streaming || thinking) && (
          <div className="message-row left">
            <div className="bubble-wrapper">
              {thinking && <ThinkingBlock text={thinking} />}
              {streaming && <div className="bubble left">{streaming}</div>}
            </div>
          </div>
        )}
        {error && (
          <div className="msg error">
            {error}
            {error.includes('API Key') && <button onClick={onOpenSettings}>去设置</button>}
            {error.includes('模板') && <button onClick={onOpenTemplates}>去模板</button>}
            {error.includes('世界书') && <button onClick={onOpenWorldBooks}>去世界书</button>}
          </div>
        )}
      </div>

      <form className="input-area" onSubmit={submit}>
        <div className="input-wrapper">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => {
              setInput(e.target.value)
              autoResize(e.target)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send()
              }
            }}
            placeholder="输入消息, Enter 发送, Shift+Enter 换行"
            aria-label="消息输入框"
          />
        </div>
        {isStreaming ? (
          <button type="button" className="stop-btn" onClick={onStop}>
            停止
          </button>
        ) : (
          <button type="submit" className="btn-send" disabled={!input.trim()}>
            发送
          </button>
        )}
      </form>
    </main>
  )
}
