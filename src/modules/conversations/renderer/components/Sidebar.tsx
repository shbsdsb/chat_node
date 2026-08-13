import type { ConversationSummary } from '../../shared/conversation.types'

interface Props {
  conversations: ConversationSummary[]
  currentId: string | null
  onSelect: (id: string) => void
  onNew: () => void
  onDelete: (id: string) => void
  onOpenSettings: () => void
  onOpenTemplates: () => void
  onOpenWorldBooks: () => void
}

export default function Sidebar({ conversations, currentId, onSelect, onNew, onDelete, onOpenSettings, onOpenTemplates, onOpenWorldBooks }: Props) {
  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <button className="new-btn" onClick={onNew}>
          + 新建对话
        </button>
        <button className="settings-btn" onClick={onOpenSettings}>
          ⚙ 设置
        </button>
        <button className="settings-btn" onClick={onOpenTemplates}>
          📋 模板
        </button>
        <button className="settings-btn" onClick={onOpenWorldBooks}>
          🌍 世界书
        </button>
      </div>
      <ul className="conv-list">
        {conversations.map((c) => (
          <li key={c.id} className={c.id === currentId ? 'conv-item active' : 'conv-item'}>
            <button className="conv-title" onClick={() => onSelect(c.id)}>
              {c.title}
            </button>
            <button className="conv-delete" onClick={() => onDelete(c.id)}>
              ✕
            </button>
          </li>
        ))}
      </ul>
    </aside>
  )
}
