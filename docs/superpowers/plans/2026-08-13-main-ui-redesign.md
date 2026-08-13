# 主界面 UI 改版实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 按 `命令.md` 原型把聊天主界面与模板/世界书/设置页统一重做为 CSS 变量主题体系(亮/暗),零新增依赖。

**Architecture:** 全部样式集中在 `src/renderer/src/styles.css`,以 `:root` + `[data-theme="dark"]` CSS 变量承载双主题;`data-theme` 挂在 `<html>` 上,由新增 `useTheme` hook(localStorage + prefers-color-scheme)驱动。主聊天界面(Sidebar/ChatView)markup 按原型重写(气泡、时间戳、打字指示器、流式、移动端汉堡),模板/世界书/设置页只做样式迁移,数据流与主进程零改动。

**Tech Stack:** React 19 + TypeScript,单文件全局 CSS(CSS 变量),zustand(仅复用,不新增 store),electron-vite。

## Global Constraints

- **零新增第三方依赖**(项目硬约定,本计划只新增一个 `useTheme.ts` 纯 hook,无依赖)
- **不触碰主进程 / IPC / store / service**:任何改动只发生在 `src/renderer/` 与 `src/modules/*/renderer/`
- **不固化角色名**:聊天标题 = 当前会话标题(无会话显示"新对话"),原型里的"苏小棠"/猫娘是误判,一律不采用
- **无头像**:消息只渲染气泡 + 时间戳,不做 avatar
- **流式交互**:`isStreaming && streaming === ''` 显示三点打字指示器,收到首 token 后(`streaming` 非空)显示实时流式文本气泡
- **用户可见文案一律简体中文**
- **消息时间**:用 `Message.createdAt`(`toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })`)
- **主题初始化优先级**:localStorage('theme') → `prefers-color-scheme: dark` → 亮色;切换按钮在聊天区 header,图标随主题切换(亮色显示月亮,暗色显示太阳)
- 渲染层无既有组件单测,每个任务的验证 = `npm run typecheck` + `npm run build`;最终 Task 6 额外跑 `npm test`(存量必须全绿)与 `npm run dev` 冒烟
- `命令.md`、`tmp.txt`、`Typora_Hook_Log.txt` 为工作区未跟踪文件,不要 add/commit 它们

---

### Task 1: 主题系统(useTheme hook + 全局 CSS 变量)

**Files:**
- Create: `src/renderer/src/useTheme.ts`
- Modify: `src/renderer/src/App.tsx`(仅加一行 hook 调用,驱动 `data-theme` 初始化)
- Modify: `src/renderer/src/styles.css`(顶部替换为重置 + 亮/暗 token)

**Interfaces:**
- Produces: `useTheme(): { theme: 'light' | 'dark'; toggleTheme: () => void }` —— 挂在 `document.documentElement` 的 `data-theme`,写入 `localStorage['theme']`

- [ ] **Step 1: 创建 useTheme hook**

`src/renderer/src/useTheme.ts` 完整内容:

```ts
type Theme = 'light' | 'dark'

function getInitialTheme(): Theme {
  const saved = localStorage.getItem('theme')
  if (saved === 'light' || saved === 'dark') return saved
  if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark'
  return 'light'
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme)

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem('theme', theme)
  }, [theme])

  const toggleTheme = () => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))

  return { theme, toggleTheme }
}
```

需要在文件头补 React 导入:

```ts
import { useEffect, useState } from 'react'
```

- [ ] **Step 2: App.tsx 挂载 hook**

在 `src/renderer/src/App.tsx` 顶部 import 下方新增:

```ts
import { useTheme } from './useTheme'
```

在 `export default function App() {` 内第一行新增:

```ts
  useTheme()
```

(当前仅用副作用初始化 `data-theme`;Task 3 会改为解构并传给 ChatView。此步保持编译通过。)

- [ ] **Step 3: styles.css 顶部替换为重置 + 亮/暗 token**

删除 `styles.css` 第 1-17 行(旧 `*` 重置、`html/body/#root`、`body` 三块),替换为:

```css
/* ========== 全局重置 ========== */
* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

html,
body,
#root {
  height: 100%;
}

/* ========== CSS 变量(亮色/暗色主题) ========== */
:root {
  --primary: #2b6df6;
  --primary-hover: #1d4ed8;
  --primary-soft: rgba(43, 109, 246, 0.12);
  --bg: #ffffff;
  --bg-secondary: #f9fafb;
  --sidebar-bg: rgba(249, 250, 251, 0.85);
  --border: #e5e7eb;
  --text-main: #1f2937;
  --text-secondary: #4b5563;
  --text-muted: #9ca3af;
  --bubble-left: #f8f9fa;
  --bubble-left-text: #1f2937;
  --bubble-right: #2b6df6;
  --bubble-right-text: #ffffff;
  --error: #d93026;
  --error-soft: rgba(217, 48, 38, 0.12);
  --shadow-sm: 0 4px 12px rgba(0, 0, 0, 0.05);
  --shadow-md: 0 8px 24px rgba(0, 0, 0, 0.08);
  --radius-md: 12px;
  --radius-lg: 16px;
  --transition: 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  --font-sans: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', Roboto, Helvetica, Arial, sans-serif;
}

[data-theme='dark'] {
  --bg: #0f1117;
  --bg-secondary: #1a1d27;
  --sidebar-bg: rgba(22, 25, 35, 0.85);
  --border: #2a2e3a;
  --text-main: #e5e7eb;
  --text-secondary: #9ca3af;
  --text-muted: #6b7280;
  --bubble-left: #262b36;
  --bubble-left-text: #e5e7eb;
  --bubble-right: #4f7df9;
  --bubble-right-text: #ffffff;
  --shadow-sm: 0 4px 12px rgba(0, 0, 0, 0.3);
  --shadow-md: 0 8px 24px rgba(0, 0, 0, 0.4);
  --primary-soft: rgba(79, 125, 249, 0.2);
}

body {
  font-family: var(--font-sans);
  background-color: var(--bg);
  color: var(--text-main);
  overflow: hidden;
  transition: background-color 0.5s ease;
}

.app {
  display: flex;
  height: 100%;
}
```

注意:`styles.css` 末尾已有 `.app { display: flex; height: 100% }`(原第 19-22 行),替换后如重复需删除旧的那一段(保留新写的即可)。

- [ ] **Step 4: 验证**

Run: `npm run typecheck`
Expected: 两个 tsconfig 均无报错(此时旧组件样式仍在,视觉未完成属预期)。

- [ ] **Step 5: Commit**

```bash
git add src/renderer/src/useTheme.ts src/renderer/src/App.tsx src/renderer/src/styles.css
git commit -m "feat(theme): 新增 useTheme hook 与全局 CSS 变量(亮/暗双主题)"
```

---

### Task 2: 侧边栏重做(Sidebar)

**Files:**
- Modify: `src/modules/conversations/renderer/components/Sidebar.tsx`(整体重写 markup,Props 不变并新增 `open?: boolean`)
- Modify: `src/renderer/src/styles.css`(替换旧 `.sidebar*` / `.new-btn` / `.settings-btn` / `.conv-*` 样式块为侧边栏新样式;`.new-btn`/`.settings-btn` 的旧样式删除,Task 5 会给模板/世界书页重建)

**Interfaces:**
- Consumes: 现有 Props(`conversations`, `currentId`, `onSelect`, `onNew`, `onDelete`, `onOpenSettings`, `onOpenTemplates`, `onOpenWorldBooks`)
- Produces: 新增可选 prop `open?: boolean`(移动端开合,Task 4 由 App 传入);类名 `sidebar` / `btn-new-chat` / `sidebar-menu` / `menu-item` / `menu-icon` / `chat-list` / `chat-item` / `close`

- [ ] **Step 1: 重写 Sidebar.tsx**

完整替换 `src/modules/conversations/renderer/components/Sidebar.tsx` 为:

```tsx
import type { ConversationSummary } from '../../shared/conversation.types'

interface Props {
  conversations: ConversationSummary[]
  currentId: string | null
  open?: boolean
  onSelect: (id: string) => void
  onNew: () => void
  onDelete: (id: string) => void
  onOpenSettings: () => void
  onOpenTemplates: () => void
  onOpenWorldBooks: () => void
}

export default function Sidebar({ conversations, currentId, open, onSelect, onNew, onDelete, onOpenSettings, onOpenTemplates, onOpenWorldBooks }: Props) {
  return (
    <aside className={open ? 'sidebar open' : 'sidebar'}>
      <button className="btn-new-chat" onClick={onNew}>
        <svg viewBox="0 0 24 24">
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
        新建对话
      </button>
      <nav className="sidebar-menu">
        <button className="menu-item" onClick={onOpenTemplates}>
          <span className="menu-icon">
            <svg viewBox="0 0 24 24">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
            </svg>
          </span>
          提示词模板
        </button>
        <button className="menu-item" onClick={onOpenWorldBooks}>
          <span className="menu-icon">
            <svg viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="10" />
              <line x1="2" y1="12" x2="22" y2="12" />
              <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
            </svg>
          </span>
          世界书
        </button>
        <button className="menu-item" onClick={onOpenSettings}>
          <span className="menu-icon">
            <svg viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </span>
          设置
        </button>
      </nav>
      <div className="chat-list">
        {conversations.map((c) => (
          <div key={c.id} className={c.id === currentId ? 'chat-item active' : 'chat-item'} onClick={() => onSelect(c.id)}>
            <span className="chat-item-title">{c.title}</span>
            <button
              className="close"
              aria-label="删除对话"
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onDelete(c.id)
              }}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </aside>
  )
}
```

- [ ] **Step 2: styles.css 替换侧边栏样式**

删除 `styles.css` 中旧 `.sidebar`(24-31 行)、`.sidebar-header`(33-39)、`.new-btn,.settings-btn`(41-48)、`.new-btn`(50-53)、`.settings-btn`(55-58)、`.conv-list`(60-64)、`.conv-item`(66-72)、`.conv-item:hover`(74-76)、`.conv-item.active`(78-80)、`.conv-title`(82-92)、`.conv-delete`(94-97)、`.conv-delete:hover`(99-100)整块,替换为:

```css
/* ========== 侧边栏 ========== */
.sidebar {
  width: 280px;
  min-width: 280px;
  background-color: var(--sidebar-bg);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  padding: 24px 18px;
  z-index: 20;
  transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.btn-new-chat {
  background: linear-gradient(135deg, #4f7df9, #2b6df6);
  color: #fff;
  border: none;
  border-radius: var(--radius-md);
  padding: 13px 0;
  font-size: 14px;
  font-weight: 600;
  font-family: inherit;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  cursor: pointer;
  transition: all var(--transition);
  outline: none;
  box-shadow: 0 4px 12px rgba(43, 109, 246, 0.3);
}

.btn-new-chat:hover {
  background: linear-gradient(135deg, #3b6df0, #1d4ed8);
  box-shadow: 0 6px 18px rgba(43, 109, 246, 0.4);
  transform: translateY(-1px);
}

.btn-new-chat:active {
  transform: translateY(0);
  box-shadow: 0 2px 8px rgba(43, 109, 246, 0.3);
}

.btn-new-chat svg {
  width: 16px;
  height: 16px;
  stroke: currentColor;
  fill: none;
  stroke-width: 2;
}

.sidebar-menu {
  margin-top: 24px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.menu-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 14px;
  background-color: transparent;
  border: none;
  border-radius: var(--radius-md);
  cursor: pointer;
  color: var(--text-secondary);
  font-size: 14px;
  font-weight: 500;
  font-family: inherit;
  text-align: left;
  transition: all var(--transition);
  user-select: none;
  position: relative;
}

.menu-item:hover {
  background-color: var(--primary-soft);
  color: var(--text-main);
  transform: translateX(2px);
}

.menu-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  background: var(--bg);
  border-radius: 8px;
  flex-shrink: 0;
  transition: all var(--transition);
}

.menu-item:hover .menu-icon {
  background: rgba(43, 109, 246, 0.15);
}

.menu-icon svg {
  width: 15px;
  height: 15px;
  stroke: currentColor;
  fill: none;
  stroke-width: 2;
}

.chat-list {
  margin-top: 32px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow-y: auto;
  flex: 1;
}

.chat-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 12px 14px;
  background-color: transparent;
  border-radius: var(--radius-md);
  color: var(--text-secondary);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: all var(--transition);
}

.chat-item:hover {
  background-color: var(--primary-soft);
  color: var(--text-main);
}

.chat-item.active {
  background-color: var(--primary-soft);
  color: var(--primary);
}

.chat-item-title {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.chat-item .close {
  font-size: 18px;
  line-height: 1;
  color: var(--text-muted);
  cursor: pointer;
  border: none;
  background: transparent;
  padding: 4px 6px;
  border-radius: 6px;
  transition: all var(--transition);
  flex-shrink: 0;
}

.chat-item .close:hover {
  color: var(--text-main);
  background: rgba(0, 0, 0, 0.05);
}
```

- [ ] **Step 3: 验证**

Run: `npm run typecheck`
Expected: 无报错(注意:模板/世界书页仍引用 `.new-btn`/`.settings-btn`,其旧样式已删但这两个类本步暂无样式——视觉退化但编译通过,Task 5 重建。若担心中间态,可把 Task 5 的 `.new-btn`/`.settings-btn` 样式提前到本步,二选一均可,推荐本步就带上最小样式:

```css
.new-btn,
.settings-btn {
  padding: 8px 12px;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-size: 14px;
  font-family: inherit;
}

.new-btn {
  background: linear-gradient(135deg, #4f7df9, #2b6df6);
  color: #fff;
}

.settings-btn {
  background: var(--bg-secondary);
  color: var(--text-main);
  border: 1px solid var(--border);
}
```

- [ ] **Step 4: Commit**

```bash
git add src/modules/conversations/renderer/components/Sidebar.tsx src/renderer/src/styles.css
git commit -m "feat(sidebar): 按原型重做侧边栏(渐变新建按钮/菜单项/会话列表)"
```

---

### Task 3: 聊天区重做(ChatView)

**Files:**
- Modify: `src/modules/chat/renderer/components/ChatView.tsx`(整体重写)
- Modify: `src/renderer/src/App.tsx`(解构 useTheme 并传给 ChatView;传 title 相关 props)
- Modify: `src/renderer/src/styles.css`(替换旧 `.chat` / `.messages` / `.empty` / `.msg*` / `.composer*` 块为聊天区新样式)

**Interfaces:**
- Consumes: 现有 Props(`conversation`, `streaming`, `isStreaming`, `error`, `onSend`, `onStop`, `onOpenSettings`, `onOpenTemplates`, `onOpenWorldBooks`);App 的 `useTheme()` 返回值
- Produces: ChatView 新 Props(`theme: 'light' | 'dark'`, `onToggleTheme: () => void`, `onToggleSidebar?: () => void`);类名 `chat-area` / `chat-header` / `btn-menu` / `chat-title` / `header-actions` / `icon-btn` / `messages-container` / `message-row` / `bubble-wrapper` / `bubble` / `timestamp` / `typing-indicator` / `empty` / `msg error` / `input-area` / `input-wrapper` / `btn-send` / `stop-btn`

- [ ] **Step 1: 重写 ChatView.tsx**

完整替换 `src/modules/chat/renderer/components/ChatView.tsx` 为:

```tsx
import { FormEvent, useRef, useState } from 'react'
import type { Conversation } from '@modules/conversations/shared/conversation.types'

interface Props {
  conversation: Conversation | null
  streaming: string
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

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

export default function ChatView({ conversation, streaming, isStreaming, error, theme, onToggleTheme, onSend, onStop, onOpenSettings, onOpenTemplates, onOpenWorldBooks, onToggleSidebar }: Props) {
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
              <div className={`bubble ${m.role === 'user' ? 'right' : 'left'}`}>{m.content}</div>
              <div className="timestamp">{formatTime(m.createdAt)}</div>
            </div>
          </div>
        ))}
        {isStreaming && !streaming && (
          <div className="message-row left">
            <div className="typing-indicator">
              <span />
              <span />
              <span />
            </div>
          </div>
        )}
        {isStreaming && streaming && (
          <div className="message-row left">
            <div className="bubble left">{streaming}</div>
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
```

- [ ] **Step 2: App.tsx 接线**

`src/renderer/src/App.tsx`:

1. 把 Task 1 的 `useTheme()` 改为解构:

```ts
  const { theme, toggleTheme } = useTheme()
```

2. `<ChatView ... />` 增加三个 props(在现有 `onOpenWorldBooks` 后):

```tsx
        theme={theme}
        onToggleTheme={toggleTheme}
        onToggleSidebar={() => {}}
```

(`onToggleSidebar` 先传空函数保持编译;Task 4 接移动端真实逻辑。)

- [ ] **Step 3: styles.css 替换聊天区样式**

删除 `styles.css` 中旧 `.chat`(106-111)、`.messages`(113-120)、`.empty`(122-125)、`.msg`(127-135)、`.msg.user`(136-140)、`.msg.assistant`(142-146)、`.msg.error`(148-153)、`.msg.error button`(155-163)、`.composer`(165-171)、`.composer textarea`(173-183)、`.composer textarea:focus`(185-187)、`.send-btn,.stop-btn`(189-196)、`.send-btn`(198-201)、`.send-btn:disabled`(203-206)、`.stop-btn`(208-210)整块,替换为:

```css
/* ========== 聊天区域 ========== */
.chat-area {
  flex: 1;
  display: flex;
  flex-direction: column;
  background-color: var(--bg);
  min-width: 0;
  position: relative;
}

.chat-header {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px 24px;
  border-bottom: 1px solid var(--border);
  background-color: var(--bg-secondary);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  transition: background-color 0.5s ease;
}

.btn-menu {
  background: none;
  border: none;
  font-size: 22px;
  line-height: 1;
  cursor: pointer;
  color: var(--text-secondary);
  padding: 6px;
  border-radius: 8px;
  transition: all var(--transition);
  display: none;
}

.btn-menu:hover {
  background-color: var(--primary-soft);
  color: var(--text-main);
}

.chat-title {
  font-size: 18px;
  font-weight: 600;
  color: var(--text-main);
  letter-spacing: 0.3px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.header-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
}

.icon-btn {
  background: none;
  border: none;
  cursor: pointer;
  padding: 6px;
  border-radius: 8px;
  color: var(--text-secondary);
  transition: all var(--transition);
  display: flex;
  align-items: center;
  justify-content: center;
}

.icon-btn:hover {
  background-color: var(--primary-soft);
  color: var(--text-main);
}

.icon-btn svg {
  width: 20px;
  height: 20px;
  stroke: currentColor;
  fill: none;
  stroke-width: 2;
}

.messages-container {
  flex: 1;
  overflow-y: auto;
  padding: 32px 32px 20px;
  display: flex;
  flex-direction: column;
  gap: 28px;
  scroll-behavior: smooth;
}

.empty {
  margin: auto;
  color: var(--text-muted);
}

.message-row {
  display: flex;
  width: 100%;
  align-items: flex-end;
  gap: 12px;
  animation: messageIn 0.4s cubic-bezier(0.4, 0, 0.2, 1) forwards;
  opacity: 0;
  transform: translateY(12px);
}

.message-row.right {
  flex-direction: row-reverse;
}

@keyframes messageIn {
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.bubble-wrapper {
  max-width: 70%;
  display: flex;
  flex-direction: column;
}

.bubble {
  max-width: 100%;
  padding: 14px 18px;
  border-radius: var(--radius-lg);
  font-size: 15px;
  line-height: 1.65;
  white-space: pre-wrap;
  word-wrap: break-word;
  word-break: break-word;
  box-shadow: var(--shadow-sm);
  transition: box-shadow var(--transition);
}

.bubble:hover {
  box-shadow: var(--shadow-md);
}

.bubble.right {
  background-color: var(--bubble-right);
  color: var(--bubble-right-text);
  border-bottom-right-radius: 4px;
  align-self: flex-end;
}

.bubble.left {
  background-color: var(--bubble-left);
  color: var(--bubble-left-text);
  border-bottom-left-radius: 4px;
  align-self: flex-start;
}

.timestamp {
  font-size: 11px;
  color: var(--text-muted);
  margin-top: 4px;
  text-align: right;
  letter-spacing: 0.3px;
}

.message-row.left .timestamp {
  text-align: left;
}

.typing-indicator {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 12px 18px;
  background-color: var(--bubble-left);
  border-radius: var(--radius-lg);
  border-bottom-left-radius: 4px;
  box-shadow: var(--shadow-sm);
  width: fit-content;
}

.typing-indicator span {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background-color: var(--text-muted);
  animation: typing 1.4s infinite both;
}

.typing-indicator span:nth-child(2) {
  animation-delay: 0.2s;
}

.typing-indicator span:nth-child(3) {
  animation-delay: 0.4s;
}

@keyframes typing {
  0%,
  60%,
  100% {
    transform: translateY(0);
    opacity: 0.4;
  }
  30% {
    transform: translateY(-8px);
    opacity: 1;
  }
}

.msg.error {
  align-self: center;
  background-color: var(--error-soft);
  color: var(--error);
  font-size: 13px;
  max-width: 70%;
  padding: 10px 14px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: center;
}

.msg.error button {
  border: none;
  background: var(--error);
  color: #fff;
  border-radius: 4px;
  padding: 2px 8px;
  cursor: pointer;
  font-family: inherit;
}

.input-area {
  padding: 20px 32px 28px;
  display: flex;
  gap: 16px;
  align-items: flex-end;
  border-top: 1px solid var(--border);
  background-color: var(--bg-secondary);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
}

.input-wrapper {
  flex: 1;
  display: flex;
  align-items: flex-end;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 4px 6px;
  transition: border-color var(--transition);
}

.input-wrapper:focus-within {
  border-color: var(--primary);
}

.input-wrapper textarea {
  flex: 1;
  resize: none;
  border: none;
  outline: none;
  background: transparent;
  color: var(--text-main);
  padding: 8px 10px;
  font-size: 14px;
  font-family: inherit;
  line-height: 1.5;
  min-height: 44px;
  max-height: 200px;
}

.btn-send,
.stop-btn {
  padding: 0 20px;
  height: 52px;
  border: none;
  border-radius: var(--radius-md);
  cursor: pointer;
  font-size: 14px;
  font-weight: 600;
  font-family: inherit;
}

.btn-send {
  background: var(--primary);
  color: #fff;
}

.btn-send:hover:not(:disabled) {
  background: var(--primary-hover);
}

.btn-send:disabled {
  background: var(--text-muted);
  cursor: not-allowed;
  opacity: 0.5;
}

.stop-btn {
  background: var(--error);
  color: #fff;
}
```

注意:模板/世界书页仍使用 `.msg.error`(Task 5 复查,此处样式已对它们生效,无需再改)。

- [ ] **Step 4: 验证**

Run: `npm run typecheck`
Expected: 无报错。

- [ ] **Step 5: Commit**

```bash
git add src/modules/chat/renderer/components/ChatView.tsx src/renderer/src/App.tsx src/renderer/src/styles.css
git commit -m "feat(chat): 按原型重做聊天区(header/气泡/时间戳/打字指示器/流式/输入区)"
```

---

### Task 4: 移动端适配 + App 布局接线

**Files:**
- Modify: `src/renderer/src/App.tsx`(mobileOpen 状态、overlay、resize 复位、Sidebar open 传递、ChatView onToggleSidebar 接线)
- Modify: `src/renderer/src/styles.css`(追加 responsive 块)

**Interfaces:**
- Consumes: Sidebar `open?: boolean`;ChatView `onToggleSidebar?: () => void`
- Produces: `.overlay` 类名;`<html>` 无变化

- [ ] **Step 1: App.tsx 增加移动端状态**

`src/renderer/src/App.tsx` 中:

1. 顶部 state 区新增:

```ts
  const [mobileOpen, setMobileOpen] = useState(false)
```

2. 新增 resize 复位 effect(放在现有 effect 附近):

```ts
  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth > 768) setMobileOpen(false)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
```

3. 会话选择/新建时关闭移动端侧边栏(修改 `handleNew` 与新增包装):

```ts
  const handleNew = async () => {
    const conv = await window.api.createConversation()
    await refreshList()
    setCurrentId(conv.id)
    setMobileOpen(false)
  }
```

并在 `handleDelete` 后新增:

```ts
  const handleSelect = (id: string) => {
    setMobileOpen(false)
    setCurrentId(id)
  }
```

4. `<Sidebar ... />` 传 `open={mobileOpen}`,`onSelect={handleSelect}`;`<ChatView ... />` 的 `onToggleSidebar={() => setMobileOpen((v) => !v)}` 替换原空函数:

```tsx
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
```

5. 在 `</div>` 闭合前(`{showSettings && <SettingsModal ... />}` 之后)追加 overlay:

```tsx
      {mobileOpen && <div className="overlay show" onClick={() => setMobileOpen(false)} />}
```

- [ ] **Step 2: styles.css 追加 responsive 块**

在 `styles.css` **文件末尾**追加:

```css
/* ========== 移动端适配 ========== */
.overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  z-index: 15;
  display: none;
}

.overlay.show {
  display: block;
}

@media (max-width: 768px) {
  .sidebar {
    position: fixed;
    left: 0;
    top: 0;
    bottom: 0;
    transform: translateX(-100%);
    box-shadow: var(--shadow-md);
  }

  .sidebar.open {
    transform: translateX(0);
  }

  .btn-menu {
    display: block;
  }

  .chat-title {
    font-size: 16px;
  }

  .messages-container {
    padding: 20px 16px 16px;
  }

  .input-area {
    padding: 14px 16px 20px;
  }
}
```

- [ ] **Step 3: 验证**

Run: `npm run typecheck && npm run build`
Expected: 均成功,`out/` 产物生成。

- [ ] **Step 4: Commit**

```bash
git add src/renderer/src/App.tsx src/renderer/src/styles.css
git commit -m "feat(ui): 移动端侧边栏开合(汉堡按钮+遮罩)+ 宽屏自动复位"
```

---

### Task 5: 模板/世界书/设置页样式迁移

**Files:**
- Modify: `src/renderer/src/styles.css`(将 `.templates-page` / `.tpl-*` / `.wb-*` / `.modal-*` / `.add-entry-btn` / `.entry-*` 全部迁移到 CSS 变量)

**Interfaces:**
- Consumes: Task 1 定义的 token(`--bg`/`--bg-secondary`/`--border`/`--text-main`/`--text-secondary`/`--text-muted`/`--primary`/`--primary-soft`/`--primary-hover`/`--radius-md`/`--radius-lg`/`--shadow-md`)
- Produces: 无新类名;模板/世界书/设置页 markup 与逻辑零改动

- [ ] **Step 1: 迁移 modal 样式**

`styles.css` 中 `.modal-mask`(213-220)与 `.modal`(222-227)替换为:

```css
.modal-mask {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 30;
}

.modal {
  width: 400px;
  max-width: calc(100vw - 32px);
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  padding: 20px;
  box-shadow: var(--shadow-md);
}
```

其余 `.modal h2`(229-231)、`.modal form`(234-236)、`.modal label`(240-247)、`.modal input`(248-254)、`.modal-actions`(255-260)、`.modal-actions button`(262-267)、`.modal-actions button[type='button']`(269-271)、`.modal-actions button[type='submit']`(273-275)、`.modal-section`(278-284)、`.modal-section h3`(286-288)、`.modal label.modal-check`(290-294)按下列映射逐块修改(把颜色字面量换成变量,其余属性不动):

- `.modal h2`:`color: var(--text-main)`
- `.modal label`:`color: var(--text-secondary)`
- `.modal input` 与 `.modal select`:`background: var(--bg); border-color: var(--border); color: var(--text-main)`
- `.modal-actions button[type='button']`:`background: var(--bg-secondary); color: var(--text-main)`
- `.modal-actions button[type='submit']`:`background: var(--primary); color: #fff`
- `.modal label.modal-check` 不变
- 新增缺失的 `.modal select` 规则(现有 CSS 无 select 样式,补上):

```css
.modal select {
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 8px;
  font-size: 14px;
  background: var(--bg);
  color: var(--text-main);
}
```

- [ ] **Step 2: 迁移模板页样式**

`.templates-page`(296-299)、`.tpl-sidebar`(301-306)、`.tpl-sidebar-header`(308-316)、`.tpl-sidebar-header h2`(318-320)、`.tpl-list`(322-326)、`.tpl-item`(328-334)、`.tpl-item.active`(336-338)、`.tpl-name`(340-348)、`.tpl-active-mark`(351-354)、`.tpl-actions`(356-359)、`.tpl-actions button`(361-368)、`.tpl-footer`(370-373)、`.tpl-editor`(375-380)、`.tpl-empty`(382-384)、`.tpl-editor-header`(389-394)、`.tpl-name-input`(396-404)、`.tpl-hint`(406-409)、`.tpl-entries`(411-414)、`.entry-row`(417-425)、`.entry-row select`(427-433)、`.entry-row textarea`(435-443)、`.entry-fixed`(446-449)、`.entry-fixed-label`(451-456)、`.entry-actions`(458-461)、`.entry-actions button`(463-471)、`.entry-actions button:disabled`(473-475)、`.entry-delete:hover`(478-480)、`.add-entry-btn`(482-490)按映射修改:

- `background: #ffffff` → `var(--bg)`;`background: #fafbfc` → `var(--bg-secondary)`;`background: #f5f6f8` → `var(--bg-secondary)`;`background: #f0f1f3` → `var(--bg-secondary)`
- `border: 1px solid #e5e6eb` / `#f0f1f3` → `var(--border)`
- `border-color: #d6d8dc` → `var(--border)`
- `color: #1f2329` → `var(--text-main)`;`color: #4e5560` → `var(--text-secondary)`;`color: #9aa0a8` → `var(--text-muted)`;`color: #6b7280` → `var(--text-muted)`
- `background: #e8f0fe` → `var(--primary-soft)`
- `border-radius: 8px`/`6px` 保留;`.tpl-item.active` 补充 `color: var(--primary)`
- `.add-entry-btn`:`border: 1px dashed var(--border); background: var(--bg); color: var(--text-secondary)`
- `.entry-actions button`:`background: var(--bg-secondary); border-color: var(--border); color: var(--text-secondary)`
- `.tpl-name-input` 中 `background: #fff` → `var(--bg)`;`.tpl-actions button` 中 `#f0f1f3` 背景 → `var(--bg-secondary)`
- 输入控件(textarea/select/input)统一补 `background: var(--bg); color: var(--text-main)`
- `.tpl-empty` 已是 `color: #9aa0a8` → `var(--text-muted)`

- [ ] **Step 3: 迁移世界书样式**

`.wb-entry`(492-500)、`.wb-entry-head`(502-508)、`.wb-name-input`(510-514)、`.wb-entry-head select`(516-521)、`.wb-mode`(523-528)、`.wb-order`(531-536)、`.wb-order input`(539-545)、`.wb-keywords`(547-549)、`.wb-kw-input`(552-557)、`.wb-content`(559-567)按 Step 2 同一映射规则修改(`#ffffff` → `var(--bg)`、`#d6d8dc` → `var(--border)`、文本色 → `var(--text-*)`),输入控件补 `background: var(--bg); color: var(--text-main)`。

- [ ] **Step 4: 验证**

Run: `npm run typecheck && npm run build`
Expected: 均成功。

- [ ] **Step 5: Commit**

```bash
git add src/renderer/src/styles.css
git commit -m "style(templates/worldbooks/settings): 样式迁移到 CSS 变量,暗色自适应"
```

---

### Task 6: 全量验证与收尾

**Files:**
- 无代码改动(除非验证发现问题)

- [ ] **Step 1: 存量测试**

Run: `npm test`
Expected: 全部测试通过(chat/conversations/core/main/settings/templates/world-books 各目录全绿)。

- [ ] **Step 2: 类型与构建**

Run: `npm run typecheck && npm run build`
Expected: 均成功。

- [ ] **Step 3: 冒烟检查(手动)**

Run: `npm run dev`
逐项核对:
- 亮色默认;点 header 月亮图标切暗色,刷新后保持(localStorage);系统暗色偏好下首启为暗色
- 侧边栏:新建对话渐变按钮 hover 上浮;模板/世界书/设置菜单项点击打开对应页;会话列表当前项高亮、删除可用
- 聊天:发送消息显示右侧蓝气泡 + 时间戳;AI 回复先出现三点打字指示器,随后实时流式文本;错误提示(如未配 API Key)显示"去设置"跳转
- 输入框:自动增高,超过 200px 停止;空输入时"发送"禁用;流式中显示"停止"
- 模板/世界书/设置页:暗色下背景/输入框/边框均正确适配;功能(增删改、激活、保存)与改版前一致
- 窗口缩窄至 <768px:汉堡按钮出现,点开侧边栏 + 遮罩,点遮罩/选会话关闭

- [ ] **Step 4: 收尾检查**

```bash
git status --short
```

Expected: 仅 `命令.md`、`tmp.txt`、`Typora_Hook_Log.txt` 三个未跟踪文件(不提交);工作区无其他残留。若本计划文档尚未提交,补交:

```bash
git add docs/superpowers/plans/2026-08-13-main-ui-redesign.md
git commit -m "docs: 主界面 UI 改版实施计划"
```

- [ ] **Step 5: 完成声明**

确认:6 个任务全部完成,`npm test` / `npm run typecheck` / `npm run build` 全绿,`npm run dev` 冒烟通过。
