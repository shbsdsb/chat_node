import { useEffect, useMemo, useState } from 'react'
import type { FixedEntryId, PromptEntry, PromptTemplate, PromptTemplateSummary } from '../../shared/template.types'

interface Props {
  onClose: () => void
}

const FIXED_LABELS: Record<FixedEntryId, string> = {
  chat_history: 'chat_history(自动替换为对话历史)',
  user_input: 'user_input(自动替换为本次输入)',
  character_before: 'character_before(插入角色定义前的世界书条目)',
  character_after: 'character_after(插入角色定义后的世界书条目)',
  system_depth: 'system_depth(插入系统深度的世界书条目)',
  user_depth: 'user_depth(插入用户深度的世界书条目)'
}

const FIXED_IDS: FixedEntryId[] = ['chat_history', 'user_input', 'character_before', 'character_after', 'system_depth', 'user_depth']

const ROLE_LABELS: Record<PromptEntry['role'], string> = {
  system: 'system',
  user: 'user',
  assistant: 'assistant'
}

function genEntryId(): string {
  return 'e_' + Math.random().toString(36).slice(2, 10)
}

export default function TemplatesView({ onClose }: Props) {
  const [templates, setTemplates] = useState<PromptTemplateSummary[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [template, setTemplate] = useState<PromptTemplate | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refreshList = async () => {
    const [list, active] = await Promise.all([window.api.listTemplates(), window.api.getActiveTemplate()])
    setTemplates(list)
    setActiveId(active)
  }

  // 首次进入:自动选中激活模板,无则选中第一个
  useEffect(() => {
    ;(async () => {
      const [list, active] = await Promise.all([window.api.listTemplates(), window.api.getActiveTemplate()])
      setTemplates(list)
      setActiveId(active)
      setSelectedId(list.find((t) => t.id === active)?.id ?? list[0]?.id ?? null)
    })()
  }, [])

  useEffect(() => {
    if (!selectedId) return
    let cancelled = false
    window.api.getTemplate(selectedId).then((t) => {
      if (!cancelled) setTemplate(t)
    })
    return () => {
      cancelled = true
    }
  }, [selectedId])

  const persist = async (next: PromptTemplate) => {
    setTemplate(next)
    try {
      await window.api.updateTemplate(next)
      setError(null)
      setTemplates((prev) =>
        prev.map((s) => (s.id === next.id ? { id: next.id, name: next.name, updatedAt: Date.now() } : s))
      )
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const handleNew = async () => {
    const t = await window.api.createTemplate()
    await refreshList()
    setSelectedId(t.id)
    setTemplate(t)
  }

  const handleDelete = async (id: string) => {
    if (!window.confirm('确定删除该模板?')) return
    await window.api.deleteTemplate(id)
    if (id === selectedId) {
      setSelectedId(null)
      setTemplate(null)
    }
    if (id === activeId) setActiveId(null)
    await refreshList()
  }

  const handleSetActive = async (id: string | null) => {
    await window.api.setActiveTemplate(id)
    setActiveId(id)
  }

  const handleRename = async (name: string) => {
    if (template) await persist({ ...template, name })
  }

  const moveItem = (index: number, dir: -1 | 1) => {
    if (!template) return
    const order = [...template.order]
    const target = index + dir
    if (target < 0 || target >= order.length) return
    ;[order[index], order[target]] = [order[target], order[index]]
    persist({ ...template, order })
  }

  const addEntry = () => {
    if (!template) return
    const id = genEntryId()
    const entry: PromptEntry = { id, role: 'system', content: '', kind: 'text' }
    persist({ ...template, entries: [...template.entries, entry], order: [...template.order, id] })
  }

  const updateEntry = (id: string, patch: Partial<PromptEntry>) => {
    if (!template) return
    persist({
      ...template,
      entries: template.entries.map((e) => (e.id === id ? { ...e, ...patch } : e))
    })
  }

  const removeEntry = (id: string) => {
    if (!template) return
    persist({
      ...template,
      entries: template.entries.filter((e) => e.id !== id),
      order: template.order.filter((o) => o !== id)
    })
  }

  const entriesById = useMemo(() => new Map(template?.entries.map((e) => [e.id, e]) ?? []), [template])

  return (
    <div className="templates-page">
      <aside className="tpl-sidebar">
        <div className="tpl-sidebar-header">
          <h2>模板</h2>
          <button className="new-btn" onClick={handleNew}>
            + 新建模板
          </button>
        </div>
        <ul className="tpl-list">
          {templates.map((t) => (
            <li key={t.id} className={t.id === selectedId ? 'tpl-item active' : 'tpl-item'}>
              <button className="tpl-name" onClick={() => setSelectedId(t.id)}>
                {t.name}
                {t.id === activeId && <span className="tpl-active-mark">● 激活</span>}
              </button>
              <div className="tpl-actions">
                {t.id === activeId ? (
                  <button onClick={() => handleSetActive(null)}>取消激活</button>
                ) : (
                  <button onClick={() => handleSetActive(t.id)}>设为激活</button>
                )}
                <button onClick={() => handleDelete(t.id)}>删除</button>
              </div>
            </li>
          ))}
        </ul>
        <div className="tpl-footer">
          <button className="settings-btn" onClick={onClose}>
            ← 返回聊天
          </button>
        </div>
      </aside>

      <main className="tpl-editor">
        {!template ? (
          <div className="tpl-empty">选择或新建一个模板开始编辑</div>
        ) : (
          <>
            <div className="tpl-editor-header">
              <input
                className="tpl-name-input"
                value={template.name}
                onChange={(e) => handleRename(e.target.value)}
                aria-label="模板名称"
              />
              <span className="tpl-hint">固定条目不可删除;聊天历史与本次输入在发送时自动替换</span>
            </div>
            {error && <div className="msg error">{error}</div>}
            <div className="tpl-entries">
              {template.order.map((item, index) => {
                if (FIXED_IDS.includes(item as FixedEntryId)) {
                  const fixedId = item as FixedEntryId
                  return (
                    <div key={fixedId} className="entry-row entry-fixed">
                      <span className="entry-fixed-label">{FIXED_LABELS[fixedId]}</span>
                      <div className="entry-actions">
                        <button onClick={() => moveItem(index, -1)} disabled={index === 0}>↑</button>
                        <button onClick={() => moveItem(index, 1)} disabled={index === template.order.length - 1}>↓</button>
                      </div>
                    </div>
                  )
                }
                const entry = entriesById.get(item)
                if (!entry) return null
                return (
                  <div key={entry.id} className="entry-row">
                    <select value={entry.role} onChange={(e) => updateEntry(entry.id, { role: e.target.value as PromptEntry['role'] })}>
                      {Object.entries(ROLE_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                    <textarea
                      value={entry.content}
                      onChange={(e) => updateEntry(entry.id, { content: e.target.value })}
                      placeholder="提示词内容"
                    />
                    <div className="entry-actions">
                      <button onClick={() => moveItem(index, -1)} disabled={index === 0}>↑</button>
                      <button onClick={() => moveItem(index, 1)} disabled={index === template.order.length - 1}>↓</button>
                      <button className="entry-delete" onClick={() => removeEntry(entry.id)}>✕</button>
                    </div>
                  </div>
                )
              })}
              <button className="add-entry-btn" onClick={addEntry}>
                + 添加条目
              </button>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
