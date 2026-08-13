import { useEffect, useState } from 'react'
import type { WorldBook, WorldBookAddress, WorldBookEntry, WorldBookSummary } from '../../shared/worldBook.types'

interface Props {
  onClose: () => void
}

const ADDRESS_LABELS: Record<WorldBookAddress, string> = {
  character_before: '角色定义前',
  character_after: '角色定义后',
  system_depth: '系统深度',
  user_depth: '用户深度'
}

function genEntryId(): string {
  return 'w_' + Math.random().toString(36).slice(2, 10)
}

export default function WorldBooksView({ onClose }: Props) {
  const [books, setBooks] = useState<WorldBookSummary[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [book, setBook] = useState<WorldBook | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refreshList = async () => {
    const [list, active] = await Promise.all([window.api.listWorldBooks(), window.api.getActiveWorldBook()])
    setBooks(list)
    setActiveId(active)
  }

  useEffect(() => {
    ;(async () => {
      const [list, active] = await Promise.all([window.api.listWorldBooks(), window.api.getActiveWorldBook()])
      setBooks(list)
      setActiveId(active)
      setSelectedId(list.find((b) => b.id === active)?.id ?? list[0]?.id ?? null)
    })()
  }, [])

  useEffect(() => {
    if (!selectedId) return
    let cancelled = false
    window.api.getWorldBook(selectedId).then((b) => {
      if (!cancelled) setBook(b)
    })
    return () => {
      cancelled = true
    }
  }, [selectedId])

  const persist = async (next: WorldBook) => {
    setBook(next)
    try {
      await window.api.updateWorldBook(next)
      setError(null)
      setBooks((prev) =>
        prev.map((s) => (s.id === next.id ? { id: next.id, name: next.name, updatedAt: Date.now() } : s))
      )
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const handleNew = async () => {
    const b = await window.api.createWorldBook()
    await refreshList()
    setSelectedId(b.id)
    setBook(b)
  }

  const handleDelete = async (id: string) => {
    if (!window.confirm('确定删除该世界书?')) return
    await window.api.deleteWorldBook(id)
    if (id === selectedId) {
      setSelectedId(null)
      setBook(null)
    }
    if (id === activeId) setActiveId(null)
    await refreshList()
  }

  const handleSetActive = async (id: string | null) => {
    await window.api.setActiveWorldBook(id)
    setActiveId(id)
  }

  const handleRename = async (name: string) => {
    if (book) await persist({ ...book, name })
  }

  const moveItem = (index: number, dir: -1 | 1) => {
    if (!book) return
    const entries = [...book.entries]
    const target = index + dir
    if (target < 0 || target >= entries.length) return
    ;[entries[index], entries[target]] = [entries[target], entries[index]]
    const renumbered = entries.map((e, i) => ({ ...e, order: i }))
    persist({ ...book, entries: renumbered })
  }

  const addEntry = () => {
    if (!book) return
    const entry: WorldBookEntry = {
      id: genEntryId(),
      name: '新条目',
      address: 'character_before',
      order: book.entries.length, // 追加到末尾,order 取当前条数,与视觉顺序一致
      mode: 'constant',
      triggerKeywords: [],
      excludeKeywords: [],
      content: ''
    }
    persist({ ...book, entries: [...book.entries, entry] })
  }

  const updateEntry = (id: string, patch: Partial<WorldBookEntry>) => {
    if (!book) return
    persist({
      ...book,
      entries: book.entries.map((e) => (e.id === id ? { ...e, ...patch } : e))
    })
  }

  const removeEntry = (id: string) => {
    if (!book) return
    persist({ ...book, entries: book.entries.filter((e) => e.id !== id) })
  }

  return (
    <div className="templates-page">
      <aside className="tpl-sidebar">
        <div className="tpl-sidebar-header">
          <h2>世界书</h2>
          <button className="new-btn" onClick={handleNew}>
            + 新建世界书
          </button>
        </div>
        <ul className="tpl-list">
          {books.map((b) => (
            <li key={b.id} className={b.id === selectedId ? 'tpl-item active' : 'tpl-item'}>
              <button className="tpl-name" onClick={() => setSelectedId(b.id)}>
                {b.name}
                {b.id === activeId && <span className="tpl-active-mark">● 激活</span>}
              </button>
              <div className="tpl-actions">
                {b.id === activeId ? (
                  <button onClick={() => handleSetActive(null)}>取消激活</button>
                ) : (
                  <button onClick={() => handleSetActive(b.id)}>设为激活</button>
                )}
                <button onClick={() => handleDelete(b.id)}>删除</button>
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
        {!book ? (
          <div className="tpl-empty">选择或新建一个世界书开始编辑</div>
        ) : (
          <>
            <div className="tpl-editor-header">
              <input
                className="tpl-name-input"
                value={book.name}
                onChange={(e) => handleRename(e.target.value)}
                aria-label="世界书名称"
              />
              <span className="tpl-hint">常驻条目无条件插入;触发条目在用户输入命中关键词时插入,排除关键词优先</span>
            </div>
            {error && <div className="msg error">{error}</div>}
            <div className="tpl-entries">
              {book.entries.map((entry, index) => (
                <div key={entry.id} className="wb-entry">
                  <div className="wb-entry-head">
                    <input
                      className="wb-name-input"
                      value={entry.name}
                      onChange={(e) => updateEntry(entry.id, { name: e.target.value })}
                      placeholder="条目名称"
                    />
                    <select
                      value={entry.address}
                      onChange={(e) => updateEntry(entry.id, { address: e.target.value as WorldBookAddress })}
                    >
                      {Object.entries(ADDRESS_LABELS).map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                    <label className="wb-mode">
                      <input
                        type="checkbox"
                        checked={entry.mode === 'trigger'}
                        onChange={(e) => updateEntry(entry.id, { mode: e.target.checked ? 'trigger' : 'constant' })}
                      />
                      触发模式
                    </label>
                    <label className="wb-order">
                      顺序
                      <input
                        type="number"
                        value={entry.order}
                        onChange={(e) => updateEntry(entry.id, { order: Number(e.target.value) })}
                      />
                    </label>
                    <div className="entry-actions">
                      <button onClick={() => moveItem(index, -1)} disabled={index === 0}>↑</button>
                      <button onClick={() => moveItem(index, 1)} disabled={index === book.entries.length - 1}>↓</button>
                      <button className="entry-delete" onClick={() => removeEntry(entry.id)}>✕</button>
                    </div>
                  </div>
                  {entry.mode === 'trigger' && (
                    <div className="wb-keywords">
                      <input
                        className="wb-kw-input"
                        value={entry.triggerKeywords.join(',')}
                        onChange={(e) => updateEntry(entry.id, { triggerKeywords: e.target.value.split(',').map((k) => k.trim()).filter(Boolean) })}
                        placeholder="触发关键词,用英文逗号分隔"
                      />
                      <input
                        className="wb-kw-input"
                        value={entry.excludeKeywords.join(',')}
                        onChange={(e) => updateEntry(entry.id, { excludeKeywords: e.target.value.split(',').map((k) => k.trim()).filter(Boolean) })}
                        placeholder="排除关键词(优先),用英文逗号分隔"
                      />
                    </div>
                  )}
                  <textarea
                    className="wb-content"
                    value={entry.content}
                    onChange={(e) => updateEntry(entry.id, { content: e.target.value })}
                    placeholder="世界信息内容"
                  />
                </div>
              ))}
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
