import { FormEvent, useState } from 'react'
import type { Conversation } from '@modules/conversations/shared/conversation.types'

interface Props {
  conversation: Conversation | null
  streaming: string
  isStreaming: boolean
  error: string | null
  onSend: (content: string) => void
  onStop: () => void
  onOpenSettings: () => void
  onOpenTemplates: () => void
  onOpenWorldBooks: () => void
}

export default function ChatView({ conversation, streaming, isStreaming, error, onSend, onStop, onOpenSettings, onOpenTemplates, onOpenWorldBooks }: Props) {
  const [input, setInput] = useState('')

  const send = () => {
    const text = input.trim()
    if (!text || isStreaming) return
    onSend(text)
    setInput('')
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    send()
  }

  const messages = conversation?.messages ?? []

  return (
    <main className="chat">
      <div className="messages">
        {messages.length === 0 && !isStreaming && <div className="empty">开始一段新对话吧</div>}
        {messages.map((m) => (
          <div key={m.id} className={`msg ${m.role}`}>
            {m.content}
          </div>
        ))}
        {isStreaming && <div className="msg assistant">{streaming}</div>}
        {error && (
          <div className="msg error">
            {error}
            {error.includes('API Key') && (
              <button onClick={onOpenSettings}>去设置</button>
            )}
            {error.includes('模板') && <button onClick={onOpenTemplates}>去模板</button>}
            {error.includes('世界书') && <button onClick={onOpenWorldBooks}>去世界书</button>}
          </div>
        )}
      </div>
      <form className="composer" onSubmit={submit}>
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="输入消息,Enter 发送,Shift+Enter 换行"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              send()
            }
          }}
        />
        {isStreaming ? (
          <button type="button" className="stop-btn" onClick={onStop}>
            停止
          </button>
        ) : (
          <button type="submit" className="send-btn" disabled={!input.trim()}>
            发送
          </button>
        )}
      </form>
    </main>
  )
}
