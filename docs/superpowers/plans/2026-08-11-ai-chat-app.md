# AI 聊天软件骨架 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 从零搭建 Electron AI 聊天桌面软件骨架,实现「配置 OpenAI 兼容 API → 会话管理 → 流式聊天 → JSON 持久化」的完整闭环。

**Architecture:** 主进程代理模式。AI 调用(`openai` SDK 流式)与 JSON 存储(会话/配置)全在主进程;渲染进程经 preload 的 `contextBridge` 以 `window.api` 白名单调用 IPC;AI 回复增量经主进程 `webContents.send` 推送,渲染进程实现打字机效果。

**Tech Stack:** Electron + electron-vite + React 18 + TypeScript + vitest + openai(SDK)

## Global Constraints

- Electron 版本:最新稳定版(≥ 30)。
- 运行时依赖仅限 `openai`、`react`、`react-dom`;其余全部 devDependencies。
- 安全基线:`contextIsolation: true`、`nodeIntegration: false`、preload 用 `contextBridge` 白名单。
- 渲染进程禁止访问 Node API 与 `process.env`;API Key 只存在于主进程与 `userData` 配置文件。
- 所有用户可见文案使用简体中文。
- 主进程 services 必须 TDD(vitest);UI 以 `typecheck` + `build` + 手动冒烟验证。
- 测试命令:`npm test`(vitest run);类型检查:`npm run typecheck`;构建:`npm run build`。
- 提交信息遵循 Conventional Commits(见各任务末尾)。

---

### Task 1: 工程脚手架初始化

**Files:**
- Create: `package.json`
- Create: `electron.vite.config.ts`
- Create: `tsconfig.json`
- Create: `tsconfig.node.json`
- Create: `tsconfig.web.json`
- Create: `vitest.config.ts`
- Create: `.gitignore`
- Create: `src/main/index.ts`
- Create: `src/main/config.ts`
- Create: `src/preload/index.ts`(最小版,Task 4 补全)
- Create: `src/renderer/index.html`
- Create: `src/renderer/src/main.tsx`(最小版,Task 5 补全)
- Create: `src/renderer/src/App.tsx`(最小版,Task 5 补全)

**Interfaces:**
- Consumes: 无(从零开始)。
- Produces: 可 `npm run build` 的工程骨架;`src/main/config.ts` 导出 `getDataDir(): string`(Task 2/4 使用)。

- [ ] **Step 1: 创建 `package.json`**

```json
{
  "name": "ai-chat-app",
  "version": "0.1.0",
  "description": "Electron AI 聊天桌面软件",
  "main": "./out/main/index.js",
  "scripts": {
    "dev": "electron-vite dev",
    "build": "electron-vite build",
    "start": "electron-vite preview",
    "test": "vitest run",
    "typecheck": "tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json"
  }
}
```

- [ ] **Step 2: 创建构建与 TS 配置**

`electron.vite.config.ts`:

```ts
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()]
  },
  preload: {
    plugins: [externalizeDepsPlugin()]
  },
  renderer: {
    plugins: [react()]
  }
})
```

`tsconfig.json`:

```json
{
  "files": [],
  "references": [
    { "path": "./tsconfig.node.json" },
    { "path": "./tsconfig.web.json" }
  ]
}
```

`tsconfig.node.json`(主进程 + preload + 构建脚本):

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "lib": ["ES2022"],
    "types": ["node"],
    "strict": true,
    "composite": true,
    "skipLibCheck": true,
    "noEmit": true,
    "esModuleInterop": true,
    "resolveJsonModule": true
  },
  "include": ["electron.vite.config.ts", "vitest.config.ts", "src/main/**/*", "src/preload/**/*"]
}
```

`tsconfig.web.json`(渲染进程):

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "jsx": "react-jsx",
    "strict": true,
    "composite": true,
    "skipLibCheck": true,
    "noEmit": true,
    "esModuleInterop": true,
    "useDefineForClassFields": true
  },
  "include": ["src/renderer/src/**/*", "src/preload/index.d.ts"]
}
```

`vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/main/**/*.test.ts']
  }
})
```

`.gitignore`:

```
node_modules/
out/
dist/
*.log
.DS_Store
```

- [ ] **Step 3: 创建主进程入口与配置**

`src/main/config.ts`:

```ts
import { app } from 'electron'
import { join } from 'path'

export function getDataDir(): string {
  return join(app.getPath('userData'), 'data')
}
```

`src/main/index.ts`:

```ts
import { app, BrowserWindow, shell } from 'electron'
import { join } from 'path'

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1000,
    height: 720,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  win.on('ready-to-show', () => win.show())
  win.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
  return win
}

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
```

- [ ] **Step 4: 创建最小 preload 与 renderer**

`src/preload/index.ts`(最小版,Task 4 替换为完整实现):

```ts
import { contextBridge } from 'electron'

contextBridge.exposeInMainWorld('api', {})
```

`src/renderer/index.html`:

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <title>AI Chat</title>
    <meta
      http-equiv="Content-Security-Policy"
      content="default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:"
    />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

`src/renderer/src/main.tsx`(最小版):

```tsx
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
```

`src/renderer/src/App.tsx`(最小版):

```tsx
export default function App() {
  return <div style={{ fontFamily: 'sans-serif', padding: 24 }}>AI Chat 骨架已就绪</div>
}
```

- [ ] **Step 5: 安装依赖**

Run: `npm install`

Expected: 安装成功,生成 `node_modules` 与 `package-lock.json`。若 npm 超时,改用镜像源重试:`npm install --registry=https://registry.npmmirror.com`。

- [ ] **Step 6: 验证构建与类型检查**

Run: `npm run typecheck`
Expected: 两条 `tsc` 均无错误退出。

Run: `npm run build`
Expected: `electron-vite build` 成功,产物输出到 `out/main`、`out/preload`、`out/renderer`。

- [ ] **Step 7: 提交**

```bash
git add .
git commit -m "chore: init electron-vite project skeleton"
```

---

### Task 2: JSON 存储服务(storage service)

**Files:**
- Create: `src/main/services/storage.ts`
- Test: `src/main/services/storage.test.ts`

**Interfaces:**
- Consumes: 无(Node 内置 `fs/promises`、`crypto`)。
- Produces(Task 4/5 依赖):
  - 类型 `Message { id: string; role: 'user' | 'assistant'; content: string; createdAt: number }`
  - 类型 `Conversation { id: string; title: string; createdAt: number; updatedAt: number; messages: Message[] }`
  - 类型 `ConversationSummary { id: string; title: string; createdAt: number; updatedAt: number }`
  - 类型 `AppConfig { apiKey: string; baseUrl: string; model: string }`
  - 常量 `DEFAULT_CONFIG: AppConfig`
  - 接口 `Storage` 及工厂 `createStorage(dataDir: string): Storage`,方法:`listConversations(): Promise<ConversationSummary[]>`、`createConversation(title?: string): Promise<Conversation>`、`getConversation(id: string): Promise<Conversation | null>`、`deleteConversation(id: string): Promise<void>`、`saveMessage(conversationId: string, message: Message): Promise<void>`、`loadConfig(): Promise<AppConfig>`、`saveConfig(config: AppConfig): Promise<void>`

- [ ] **Step 1: 写失败测试**

`src/main/services/storage.test.ts`:

```ts
import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createStorage, DEFAULT_CONFIG } from './storage'

let dir: string
let storage: ReturnType<typeof createStorage>

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ai-chat-'))
  storage = createStorage(dir)
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('storage', () => {
  it('creates and lists conversations sorted by updatedAt desc', async () => {
    const c1 = await storage.createConversation()
    await storage.saveMessage(c1.id, { id: 'm1', role: 'user', content: 'hi', createdAt: 1 })
    const c2 = await storage.createConversation('第二个')
    const list = await storage.listConversations()
    expect(list).toHaveLength(2)
    expect(list[0].id).toBe(c2.id)
    expect(list[1].id).toBe(c1.id)
  })

  it('createConversation defaults title to 新对话', async () => {
    const conv = await storage.createConversation()
    expect(conv.title).toBe('新对话')
    expect(conv.messages).toEqual([])
  })

  it('gets a conversation by id', async () => {
    const conv = await storage.createConversation('测试')
    const got = await storage.getConversation(conv.id)
    expect(got?.title).toBe('测试')
    expect(got?.id).toBe(conv.id)
  })

  it('returns null for missing conversation', async () => {
    expect(await storage.getConversation('nope')).toBeNull()
  })

  it('saveMessage appends message and bumps updatedAt', async () => {
    const conv = await storage.createConversation()
    await storage.saveMessage(conv.id, { id: 'm1', role: 'user', content: '你好', createdAt: 2 })
    const got = await storage.getConversation(conv.id)
    expect(got?.messages).toHaveLength(1)
    expect(got?.messages[0].content).toBe('你好')
    expect(got!.updatedAt).toBeGreaterThanOrEqual(conv.updatedAt)
  })

  it('saveMessage throws for unknown conversation', async () => {
    await expect(storage.saveMessage('nope', { id: 'm1', role: 'user', content: 'x', createdAt: 1 })).rejects.toThrow()
  })

  it('deletes a conversation', async () => {
    const conv = await storage.createConversation()
    await storage.deleteConversation(conv.id)
    expect(await storage.getConversation(conv.id)).toBeNull()
    expect(await storage.listConversations()).toHaveLength(0)
  })

  it('loadConfig returns DEFAULT_CONFIG when file missing', async () => {
    expect(await storage.loadConfig()).toEqual(DEFAULT_CONFIG)
  })

  it('saves and loads config', async () => {
    const cfg = { apiKey: 'sk-test', baseUrl: 'http://localhost:11434/v1', model: 'llama3' }
    await storage.saveConfig(cfg)
    expect(await storage.loadConfig()).toEqual(cfg)
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/main/services/storage.test.ts`
Expected: FAIL——`Cannot find module './storage'`(文件尚未创建)。

- [ ] **Step 3: 实现 storage service**

`src/main/services/storage.ts`:

```ts
import { promises as fs } from 'fs'
import { join } from 'path'
import { randomUUID } from 'crypto'

export interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: number
}

export interface Conversation {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  messages: Message[]
}

export interface ConversationSummary {
  id: string
  title: string
  createdAt: number
  updatedAt: number
}

export interface AppConfig {
  apiKey: string
  baseUrl: string
  model: string
}

export const DEFAULT_CONFIG: AppConfig = {
  apiKey: '',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini'
}

export interface Storage {
  listConversations(): Promise<ConversationSummary[]>
  createConversation(title?: string): Promise<Conversation>
  getConversation(id: string): Promise<Conversation | null>
  deleteConversation(id: string): Promise<void>
  saveMessage(conversationId: string, message: Message): Promise<void>
  loadConfig(): Promise<AppConfig>
  saveConfig(config: AppConfig): Promise<void>
}

function conversationsDir(dataDir: string): string {
  return join(dataDir, 'conversations')
}

function conversationPath(dataDir: string, id: string): string {
  return join(conversationsDir(dataDir), `${id}.json`)
}

function configPath(dataDir: string): string {
  return join(dataDir, 'config.json')
}

export function createStorage(dataDir: string): Storage {
  async function listConversations(): Promise<ConversationSummary[]> {
    const dir = conversationsDir(dataDir)
    await fs.mkdir(dir, { recursive: true })
    const files = await fs.readdir(dir)
    const summaries: ConversationSummary[] = []
    for (const file of files) {
      if (!file.endsWith('.json')) continue
      try {
        const raw = await fs.readFile(join(dir, file), 'utf-8')
        const conv = JSON.parse(raw) as Conversation
        summaries.push({ id: conv.id, title: conv.title, createdAt: conv.createdAt, updatedAt: conv.updatedAt })
      } catch {
        // 跳过损坏文件
      }
    }
    return summaries.sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async function createConversation(title = '新对话'): Promise<Conversation> {
    const now = Date.now()
    const conv: Conversation = { id: randomUUID(), title, createdAt: now, updatedAt: now, messages: [] }
    await fs.mkdir(conversationsDir(dataDir), { recursive: true })
    await fs.writeFile(conversationPath(dataDir, conv.id), JSON.stringify(conv, null, 2), 'utf-8')
    return conv
  }

  async function getConversation(id: string): Promise<Conversation | null> {
    try {
      const raw = await fs.readFile(conversationPath(dataDir, id), 'utf-8')
      return JSON.parse(raw) as Conversation
    } catch {
      return null
    }
  }

  async function deleteConversation(id: string): Promise<void> {
    await fs.rm(conversationPath(dataDir, id), { force: true })
  }

  async function saveMessage(conversationId: string, message: Message): Promise<void> {
    const conv = await getConversation(conversationId)
    if (!conv) throw new Error(`conversation not found: ${conversationId}`)
    conv.messages.push(message)
    conv.updatedAt = Date.now()
    await fs.writeFile(conversationPath(dataDir, conversationId), JSON.stringify(conv, null, 2), 'utf-8')
  }

  async function loadConfig(): Promise<AppConfig> {
    try {
      const raw = await fs.readFile(configPath(dataDir), 'utf-8')
      return { ...DEFAULT_CONFIG, ...(JSON.parse(raw) as Partial<AppConfig>) }
    } catch {
      return { ...DEFAULT_CONFIG }
    }
  }

  async function saveConfig(config: AppConfig): Promise<void> {
    await fs.mkdir(dataDir, { recursive: true })
    await fs.writeFile(configPath(dataDir), JSON.stringify(config, null, 2), 'utf-8')
  }

  return {
    listConversations,
    createConversation,
    getConversation,
    deleteConversation,
    saveMessage,
    loadConfig,
    saveConfig
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/main/services/storage.test.ts`
Expected: PASS,9 个用例全部通过。

- [ ] **Step 5: 提交**

```bash
git add src/main/services/storage.ts src/main/services/storage.test.ts
git commit -m "feat: add JSON storage service"
```

---

### Task 3: OpenAI 兼容流式聊天服务(ai service)

**Files:**
- Create: `src/main/services/ai.ts`
- Test: `src/main/services/ai.test.ts`

**Interfaces:**
- Consumes: 无(`openai` SDK)。
- Produces(Task 4 依赖):
  - 类型 `ChatRequestMessage { role: 'user' | 'assistant'; content: string }`
  - 类型 `ChatOptions { apiKey: string; baseUrl: string; model: string; messages: ChatRequestMessage[]; signal?: AbortSignal }`
  - 错误码联合类型 `ChatErrorCode = 'ERR_NO_CONFIG' | 'ERR_API' | 'ERR_NETWORK' | 'ERR_CANCELLED'`
  - 类 `ChatError extends Error { code: ChatErrorCode }`
  - 函数 `streamChat(opts: ChatOptions, onDelta: (delta: string) => void): Promise<string>` —— 返回完整文本,逐块回调增量。

- [ ] **Step 1: 写失败测试**

`src/main/services/ai.test.ts`:

```ts
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatError, streamChat } from './ai'

const { mockCreate } = vi.hoisted(() => ({ mockCreate: vi.fn() }))

vi.mock('openai', () => ({
  default: vi.fn().mockReturnValue({
    chat: { completions: { create: mockCreate } }
  })
}))

async function* fakeStream(chunks: string[]): AsyncGenerator<{ choices: { delta: { content?: string } }[] }> {
  for (const c of chunks) {
    yield { choices: [{ delta: { content: c } }] }
  }
}

const opts = {
  apiKey: 'sk-test',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  messages: [{ role: 'user' as const, content: '你好' }]
}

beforeEach(() => mockCreate.mockReset())

describe('streamChat', () => {
  it('streams deltas and returns full text', async () => {
    mockCreate.mockResolvedValue(fakeStream(['你', '好', '!']))
    const deltas: string[] = []
    const full = await streamChat(opts, (d) => deltas.push(d))
    expect(deltas).toEqual(['你', '好', '!'])
    expect(full).toBe('你好!')
  })

  it('throws ERR_NO_CONFIG when apiKey is empty', async () => {
    await expect(streamChat({ ...opts, apiKey: '' }, () => {})).rejects.toMatchObject({ code: 'ERR_NO_CONFIG' })
  })

  it('maps HTTP status errors to ERR_API', async () => {
    mockCreate.mockRejectedValue({ status: 401, message: 'Invalid API key' })
    await expect(streamChat(opts, () => {})).rejects.toMatchObject({ code: 'ERR_API' })
  })

  it('maps network errors to ERR_NETWORK', async () => {
    mockCreate.mockRejectedValue(new Error('ECONNREFUSED'))
    await expect(streamChat(opts, () => {})).rejects.toMatchObject({ code: 'ERR_NETWORK' })
  })

  it('throws ERR_CANCELLED when aborted', async () => {
    const ac = new AbortController()
    ac.abort()
    mockCreate.mockRejectedValue(new Error('aborted'))
    await expect(streamChat({ ...opts, signal: ac.signal }, () => {})).rejects.toMatchObject({ code: 'ERR_CANCELLED' })
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/main/services/ai.test.ts`
Expected: FAIL——`Cannot find module './ai'`。

- [ ] **Step 3: 实现 ai service**

`src/main/services/ai.ts`:

```ts
import OpenAI from 'openai'

export interface ChatRequestMessage {
  role: 'user' | 'assistant'
  content: string
}

export interface ChatOptions {
  apiKey: string
  baseUrl: string
  model: string
  messages: ChatRequestMessage[]
  signal?: AbortSignal
}

export type ChatErrorCode = 'ERR_NO_CONFIG' | 'ERR_API' | 'ERR_NETWORK' | 'ERR_CANCELLED'

export class ChatError extends Error {
  code: ChatErrorCode
  constructor(code: ChatErrorCode, message: string) {
    super(message)
    this.name = 'ChatError'
    this.code = code
  }
}

export async function streamChat(opts: ChatOptions, onDelta: (delta: string) => void): Promise<string> {
  if (!opts.apiKey) {
    throw new ChatError('ERR_NO_CONFIG', '未配置 API Key,请先在设置中填写')
  }
  const client = new OpenAI({ apiKey: opts.apiKey, baseURL: opts.baseUrl })
  try {
    const stream = await client.chat.completions.create({
      model: opts.model,
      // ChatRequestMessage 的 role/content 是 SDK 消息类型的合法子集
      messages: opts.messages as unknown as OpenAI.Chat.Completions.ChatCompletionMessageParam[],
      stream: true,
      signal: opts.signal
    })
    let full = ''
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content
      if (delta) {
        full += delta
        onDelta(delta)
      }
    }
    return full
  } catch (err) {
    if (opts.signal?.aborted) {
      throw new ChatError('ERR_CANCELLED', '已取消')
    }
    if (err instanceof ChatError) throw err
    const anyErr = err as { status?: number; message?: string }
    if (anyErr.status != null) {
      throw new ChatError('ERR_API', `API 请求失败(HTTP ${anyErr.status}): ${anyErr.message ?? ''}`)
    }
    throw new ChatError('ERR_NETWORK', `网络错误: ${anyErr.message ?? String(err)}`)
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/main/services/ai.test.ts`
Expected: PASS,5 个用例全部通过。

- [ ] **Step 5: 提交**

```bash
git add src/main/services/ai.ts src/main/services/ai.test.ts
git commit -m "feat: add OpenAI-compatible streaming chat service"
```

---

### Task 4: IPC 层与 preload 桥

**Files:**
- Create: `src/main/ipc/conversations.ts`
- Create: `src/main/ipc/settings.ts`
- Create: `src/main/ipc/chat.ts`
- Create: `src/main/ipc/index.ts`
- Modify: `src/preload/index.ts`(替换最小版为完整实现)
- Create: `src/preload/index.d.ts`(类型声明,供 renderer 使用)
- Modify: `src/main/index.ts`(接入 `createStorage` 与 `registerIpcHandlers`)
- Test: `src/main/ipc/chat.test.ts`
- Test: `src/main/ipc/register.test.ts`

**Interfaces:**
- Consumes: `createStorage` / `Storage` / `Message` / `AppConfig` / `DEFAULT_CONFIG`(Task 2);`streamChat` / `ChatError` / `ChatRequestMessage`(Task 3);`getDataDir`(Task 1)。
- Produces(Task 5 依赖)—— `window.api` 完整 API:
  - `listConversations(): Promise<ConversationSummary[]>`
  - `createConversation(): Promise<Conversation>`
  - `getConversation(id: string): Promise<Conversation | null>`
  - `deleteConversation(id: string): Promise<void>`
  - `sendChat(conversationId: string, content: string): Promise<void>`
  - `cancelChat(conversationId: string): Promise<void>`
  - `getSettings(): Promise<AppConfig>`
  - `saveSettings(config: AppConfig): Promise<void>`
  - `onChatDelta(cb: (p: { conversationId: string; delta: string }) => void): () => void`(返回取消订阅函数)
  - `onChatDone(cb: (p: { conversationId: string; fullText: string }) => void): () => void`
  - `onChatError(cb: (p: { conversationId: string; error: { code: string; message: string } }) => void): () => void`

- [ ] **Step 1: 写失败测试(chat 编排逻辑)**

`src/main/ipc/chat.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest'
import { ChatError, runChat } from './chat'
import type { Storage } from '../services/storage'

function fakeStorage(overrides: Partial<Storage> = {}): Storage {
  return {
    listConversations: vi.fn(),
    createConversation: vi.fn(),
    getConversation: vi.fn(),
    deleteConversation: vi.fn(),
    saveMessage: vi.fn(),
    loadConfig: vi.fn(),
    saveConfig: vi.fn(),
    ...overrides
  } as unknown as Storage
}

function fakeWc() {
  const sent: { channel: string; payload: unknown }[] = []
  return {
    sent,
    send: (channel: string, payload: unknown) => sent.push({ channel, payload })
  }
}

const conv = {
  id: 'c1',
  title: 't',
  createdAt: 1,
  updatedAt: 1,
  messages: [{ id: 'm0', role: 'assistant' as const, content: '之前回复', createdAt: 1 }]
}

describe('runChat', () => {
  it('saves user message, streams deltas, saves assistant reply, emits done', async () => {
    const storage = fakeStorage({
      loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'http://x/v1', model: 'm' }),
      getConversation: vi.fn().mockResolvedValue(conv)
    })
    const saveMessage = storage.saveMessage as ReturnType<typeof vi.fn>
    const wc = fakeWc()
    const stream = vi.fn(async (_o: unknown, onDelta: (d: string) => void) => {
      onDelta('你')
      onDelta('好')
      return '你好'
    })

    await runChat({ storage, stream: stream as never }, wc as never, 'c1', 'hello')

    expect(saveMessage).toHaveBeenCalledTimes(2)
    expect(saveMessage.mock.calls[0][1]).toMatchObject({ role: 'user', content: 'hello' })
    expect(saveMessage.mock.calls[1][1]).toMatchObject({ role: 'assistant', content: '你好' })
    expect(wc.sent.filter((s) => s.channel === 'chat:delta')).toHaveLength(2)
    expect(wc.sent.some((s) => s.channel === 'chat:done' && (s.payload as { fullText: string }).fullText === '你好')).toBe(true)
    // 历史消息必须包含之前回复与本次用户消息
    const streamArg = stream.mock.calls[0][0] as { messages: { role: string; content: string }[] }
    expect(streamArg.messages).toEqual([
      { role: 'assistant', content: '之前回复' },
      { role: 'user', content: 'hello' }
    ])
  })

  it('throws ERR_NO_CONFIG when apiKey is empty', async () => {
    const storage = fakeStorage({
      loadConfig: vi.fn().mockResolvedValue({ apiKey: '', baseUrl: 'x', model: 'm' })
    })
    await expect(runChat({ storage, stream: vi.fn() as never }, fakeWc() as never, 'c1', 'hi')).rejects.toMatchObject({
      code: 'ERR_NO_CONFIG'
    })
  })

  it('throws ERR_API when conversation missing', async () => {
    const storage = fakeStorage({
      loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'x', model: 'm' }),
      getConversation: vi.fn().mockResolvedValue(null)
    })
    await expect(runChat({ storage, stream: vi.fn() as never }, fakeWc() as never, 'nope', 'hi')).rejects.toMatchObject({
      code: 'ERR_API'
    })
  })

  it('ChatError is exported', () => {
    expect(new ChatError('ERR_API', 'x').code).toBe('ERR_API')
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/main/ipc/chat.test.ts`
Expected: FAIL——`Cannot find module './chat'`。

- [ ] **Step 3: 实现 IPC 层**

`src/main/ipc/conversations.ts`:

```ts
import { ipcMain } from 'electron'
import type { Storage } from '../services/storage'

export function registerConversationIpc(storage: Storage): void {
  ipcMain.handle('conversations:list', () => storage.listConversations())
  ipcMain.handle('conversations:create', () => storage.createConversation())
  ipcMain.handle('conversations:get', (_e, id: string) => storage.getConversation(id))
  ipcMain.handle('conversations:delete', (_e, id: string) => storage.deleteConversation(id))
}
```

`src/main/ipc/settings.ts`:

```ts
import { ipcMain } from 'electron'
import type { AppConfig, Storage } from '../services/storage'

export function registerSettingsIpc(storage: Storage): void {
  ipcMain.handle('settings:get', () => storage.loadConfig())
  ipcMain.handle('settings:set', (_e, config: AppConfig) => storage.saveConfig(config))
}
```

`src/main/ipc/chat.ts`:

```ts
import { ipcMain } from 'electron'
import type { WebContents } from 'electron'
import type { Storage } from '../services/storage'
import { ChatError, streamChat } from '../services/ai'

export interface ChatDeps {
  storage: Storage
  stream: typeof streamChat
}

const controllers = new Map<string, AbortController>()

export function registerChatIpc(deps: ChatDeps): void {
  ipcMain.handle('chat:send', async (event, conversationId: string, content: string) => {
    const wc = event.sender
    const ac = new AbortController()
    controllers.set(conversationId, ac)
    try {
      await runChat({ ...deps, signal: ac.signal }, wc, conversationId, content)
    } catch (err) {
      const chatErr = err instanceof ChatError ? err : new ChatError('ERR_API', String(err))
      wc.send('chat:error', { conversationId, error: { code: chatErr.code, message: chatErr.message } })
    } finally {
      controllers.delete(conversationId)
    }
  })

  ipcMain.handle('chat:cancel', (_e, conversationId: string) => {
    controllers.get(conversationId)?.abort()
  })
}

export async function runChat(
  deps: ChatDeps & { signal?: AbortSignal },
  wc: WebContents,
  conversationId: string,
  content: string
): Promise<void> {
  const { storage, stream, signal } = deps
  const config = await storage.loadConfig()
  if (!config.apiKey) {
    throw new ChatError('ERR_NO_CONFIG', '未配置 API Key,请先在设置中填写')
  }
  const conversation = await storage.getConversation(conversationId)
  if (!conversation) {
    throw new ChatError('ERR_API', `会话不存在: ${conversationId}`)
  }

  const userMessage = { id: crypto.randomUUID(), role: 'user' as const, content, createdAt: Date.now() }
  await storage.saveMessage(conversationId, userMessage)

  const history = [
    ...conversation.messages.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user' as const, content }
  ]

  const fullText = await stream(
    { apiKey: config.apiKey, baseUrl: config.baseUrl, model: config.model, messages: history, signal },
    (delta) => wc.send('chat:delta', { conversationId, delta })
  )

  const assistantMessage = {
    id: crypto.randomUUID(),
    role: 'assistant' as const,
    content: fullText,
    createdAt: Date.now()
  }
  await storage.saveMessage(conversationId, assistantMessage)
  wc.send('chat:done', { conversationId, fullText })
}
```

`src/main/ipc/index.ts`:

```ts
import type { Storage } from '../services/storage'
import { registerConversationIpc } from './conversations'
import { registerSettingsIpc } from './settings'
import { registerChatIpc } from './chat'
import { streamChat } from '../services/ai'

export function registerIpcHandlers(storage: Storage): void {
  registerConversationIpc(storage)
  registerSettingsIpc(storage)
  registerChatIpc({ storage, stream: streamChat })
}
```

- [ ] **Step 4: 写失败测试(IPC 注册接线)**

`src/main/ipc/register.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest'

const { handlers } = vi.hoisted(() => ({ handlers: {} as Record<string, (...args: unknown[]) => unknown> }))

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel: string, fn: (...args: unknown[]) => unknown) => {
      handlers[channel] = fn
    }
  }
}))

import { registerConversationIpc } from './conversations'
import { registerSettingsIpc } from './settings'
import { registerChatIpc } from './chat'
import type { Storage } from '../services/storage'

function fakeStorage(): Storage {
  return {
    listConversations: vi.fn(),
    createConversation: vi.fn(),
    getConversation: vi.fn(),
    deleteConversation: vi.fn(),
    saveMessage: vi.fn(),
    loadConfig: vi.fn(),
    saveConfig: vi.fn()
  } as unknown as Storage
}

describe('ipc registration', () => {
  it('registers all conversation/settings channels', () => {
    registerConversationIpc(fakeStorage())
    registerSettingsIpc(fakeStorage())
    for (const ch of ['conversations:list', 'conversations:create', 'conversations:get', 'conversations:delete', 'settings:get', 'settings:set']) {
      expect(handlers[ch]).toBeTypeOf('function')
    }
  })

  it('registers chat:send and chat:cancel channels', () => {
    const storage = fakeStorage()
    registerChatIpc({ storage, stream: vi.fn() as never })
    expect(handlers['chat:send']).toBeTypeOf('function')
    expect(handlers['chat:cancel']).toBeTypeOf('function')
  })
})
```

- [ ] **Step 5: 运行测试确认通过**

Run: `npx vitest run src/main/ipc/chat.test.ts src/main/ipc/register.test.ts`
Expected: PASS,6 个用例全部通过。

- [ ] **Step 6: 完整实现 preload 与类型声明**

`src/preload/index.d.ts`:

```ts
export interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  createdAt: number
}

export interface Conversation {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  messages: Message[]
}

export interface ConversationSummary {
  id: string
  title: string
  createdAt: number
  updatedAt: number
}

export interface AppConfig {
  apiKey: string
  baseUrl: string
  model: string
}

export interface ChatDeltaPayload {
  conversationId: string
  delta: string
}

export interface ChatDonePayload {
  conversationId: string
  fullText: string
}

export interface ChatErrorPayload {
  conversationId: string
  error: { code: string; message: string }
}

export interface Api {
  listConversations(): Promise<ConversationSummary[]>
  createConversation(): Promise<Conversation>
  getConversation(id: string): Promise<Conversation | null>
  deleteConversation(id: string): Promise<void>
  sendChat(conversationId: string, content: string): Promise<void>
  cancelChat(conversationId: string): Promise<void>
  getSettings(): Promise<AppConfig>
  saveSettings(config: AppConfig): Promise<void>
  onChatDelta(cb: (payload: ChatDeltaPayload) => void): () => void
  onChatDone(cb: (payload: ChatDonePayload) => void): () => void
  onChatError(cb: (payload: ChatErrorPayload) => void): () => void
}

declare global {
  interface Window {
    api: Api
  }
}
```

`src/preload/index.ts`(完整版替换 Task 1 最小版):

```ts
import { contextBridge, ipcRenderer } from 'electron'
import type { Api, AppConfig, ChatDeltaPayload, ChatDonePayload, ChatErrorPayload } from './index.d'

const api: Api = {
  listConversations: () => ipcRenderer.invoke('conversations:list'),
  createConversation: () => ipcRenderer.invoke('conversations:create'),
  getConversation: (id: string) => ipcRenderer.invoke('conversations:get', id),
  deleteConversation: (id: string) => ipcRenderer.invoke('conversations:delete', id),
  sendChat: (conversationId: string, content: string) => ipcRenderer.invoke('chat:send', conversationId, content),
  cancelChat: (conversationId: string) => ipcRenderer.invoke('chat:cancel', conversationId),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (config: AppConfig) => ipcRenderer.invoke('settings:set', config),
  onChatDelta: (cb: (payload: ChatDeltaPayload) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: ChatDeltaPayload) => cb(payload)
    ipcRenderer.on('chat:delta', listener)
    return () => ipcRenderer.removeListener('chat:delta', listener)
  },
  onChatDone: (cb: (payload: ChatDonePayload) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: ChatDonePayload) => cb(payload)
    ipcRenderer.on('chat:done', listener)
    return () => ipcRenderer.removeListener('chat:done', listener)
  },
  onChatError: (cb: (payload: ChatErrorPayload) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: ChatErrorPayload) => cb(payload)
    ipcRenderer.on('chat:error', listener)
    return () => ipcRenderer.removeListener('chat:error', listener)
  }
}

contextBridge.exposeInMainWorld('api', api)
```

注意:`import type { ... } from './index.d'` 中 `./index.d` 指向同目录声明文件(TS 解析 `index.d.ts`)。若 tsc 报找不到模块,改为相对路径引入类型:`import type { Api } from '../preload/index.d'` 不可行(跨目录);正确做法是 preload 内直接 `import type { Api } from './index.d'`——TS 会解析 `src/preload/index.d.ts`。若仍有歧义,将类型定义放入 `src/preload/index.d.ts` 的同时,在 `src/preload/index.ts` 顶部使用 `import type { Api, AppConfig, ChatDeltaPayload, ChatDonePayload, ChatErrorPayload } from './index.d'`,并在 `src/preload/index.ts` 同目录补一个 `index.d.ts` 同名的可解析模块(该文件已存在,故可直接引用)。

- [ ] **Step 7: 接入主进程入口**

修改 `src/main/index.ts`,替换 `app.whenReady().then(() => { createWindow() ... })` 部分为:

```ts
import { app, BrowserWindow, shell } from 'electron'
import { join } from 'path'
import { getDataDir } from './config'
import { createStorage } from './services/storage'
import { registerIpcHandlers } from './ipc'

function createWindow(): BrowserWindow {
  // ...与 Task 1 完全相同,省略
}

app.whenReady().then(() => {
  const storage = createStorage(getDataDir())
  registerIpcHandlers(storage)
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
```

即:文件顶部新增 3 个 import,`whenReady` 回调内新增 `createStorage` + `registerIpcHandlers` 两行。

- [ ] **Step 8: 验证类型检查与全量测试**

Run: `npm run typecheck`
Expected: 无错误退出。

Run: `npm test`
Expected: 全部用例通过(storage 9 + ai 5 + chat 4 + register 2 = 20)。

- [ ] **Step 9: 提交**

```bash
git add src/main/ipc src/preload src/main/index.ts
git commit -m "feat: wire IPC layer and preload bridge"
```

---

### Task 5: 渲染进程 UI

**Files:**
- Create: `src/renderer/src/styles.css`
- Create: `src/renderer/src/components/Sidebar.tsx`
- Create: `src/renderer/src/components/ChatView.tsx`
- Create: `src/renderer/src/components/SettingsModal.tsx`
- Modify: `src/renderer/src/App.tsx`(替换 Task 1 最小版)
- Modify: `src/renderer/src/main.tsx`(引入 styles.css)

**Interfaces:**
- Consumes: `window.api` 全部方法(来自 preload 的全局类型 `Window['api']`,Task 4)。
- Produces: 完整聊天 UI,经 `npm run dev` 手动冒烟验证。

- [ ] **Step 1: 全局样式**

`src/renderer/src/styles.css`:

```css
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

body {
  font-family: 'Segoe UI', 'Microsoft YaHei', system-ui, sans-serif;
  background: #f5f6f8;
  color: #1f2329;
}

.app {
  display: flex;
  height: 100%;
}

.sidebar {
  width: 240px;
  min-width: 240px;
  background: #ffffff;
  border-right: 1px solid #e5e6eb;
  display: flex;
  flex-direction: column;
}

.sidebar-header {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-bottom: 1px solid #e5e6eb;
}

.new-btn,
.settings-btn {
  padding: 8px 12px;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-size: 14px;
}

.new-btn {
  background: #2563eb;
  color: #fff;
}

.settings-btn {
  background: #f0f1f3;
  color: #1f2329;
}

.conv-list {
  list-style: none;
  overflow-y: auto;
  flex: 1;
}

.conv-item {
  display: flex;
  align-items: center;
  padding: 8px 12px;
  cursor: pointer;
  gap: 8px;
}

.conv-item:hover {
  background: #f5f6f8;
}

.conv-item.active {
  background: #e8f0fe;
}

.conv-title {
  flex: 1;
  border: none;
  background: none;
  text-align: left;
  font-size: 14px;
  cursor: pointer;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.conv-delete {
  border: none;
  background: none;
  cursor: pointer;
  color: #9aa0a8;
  font-size: 12px;
}

.conv-delete:hover {
  color: #d93026;
}

.chat {
  flex: 1;
  display: flex;
  flex-direction: column;
  background: #fafbfc;
}

.messages {
  flex: 1;
  overflow-y: auto;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.empty {
  margin: auto;
  color: #9aa0a8;
}

.msg {
  max-width: 70%;
  padding: 10px 14px;
  border-radius: 10px;
  white-space: pre-wrap;
  word-break: break-word;
  line-height: 1.5;
}

.msg.user {
  align-self: flex-end;
  background: #2563eb;
  color: #fff;
}

.msg.assistant {
  align-self: flex-start;
  background: #ffffff;
  border: 1px solid #e5e6eb;
}

.msg.error {
  align-self: center;
  background: #fdecea;
  color: #d93026;
  font-size: 13px;
}

.msg.error button {
  margin-left: 8px;
  border: none;
  background: #d93026;
  color: #fff;
  border-radius: 4px;
  padding: 2px 8px;
  cursor: pointer;
}

.composer {
  display: flex;
  gap: 8px;
  padding: 12px;
  border-top: 1px solid #e5e6eb;
  background: #ffffff;
}

.composer textarea {
  flex: 1;
  resize: none;
  border: 1px solid #d6d8dc;
  border-radius: 8px;
  padding: 10px;
  font-size: 14px;
  font-family: inherit;
  min-height: 44px;
  outline: none;
}

.composer textarea:focus {
  border-color: #2563eb;
}

.send-btn,
.stop-btn {
  padding: 0 20px;
  border: none;
  border-radius: 8px;
  cursor: pointer;
  font-size: 14px;
}

.send-btn {
  background: #2563eb;
  color: #fff;
}

.send-btn:disabled {
  background: #c6cbd4;
  cursor: not-allowed;
}

.stop-btn {
  background: #d93026;
  color: #fff;
}

.modal-mask {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
}

.modal {
  width: 400px;
  background: #fff;
  border-radius: 10px;
  padding: 20px;
}

.modal h2 {
  margin-bottom: 16px;
  font-size: 18px;
}

.modal form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.modal label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 13px;
  color: #4e5560;
}

.modal input {
  border: 1px solid #d6d8dc;
  border-radius: 6px;
  padding: 8px;
  font-size: 14px;
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 8px;
}

.modal-actions button {
  padding: 8px 16px;
  border: none;
  border-radius: 6px;
  cursor: pointer;
}

.modal-actions button[type='button'] {
  background: #f0f1f3;
}

.modal-actions button[type='submit'] {
  background: #2563eb;
  color: #fff;
}
```

- [ ] **Step 2: 组件 Sidebar**

`src/renderer/src/components/Sidebar.tsx`:

```tsx
import type { ConversationSummary } from '../../preload'

interface Props {
  conversations: ConversationSummary[]
  currentId: string | null
  onSelect: (id: string) => void
  onNew: () => void
  onDelete: (id: string) => void
  onOpenSettings: () => void
}

export default function Sidebar({ conversations, currentId, onSelect, onNew, onDelete, onOpenSettings }: Props) {
  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <button className="new-btn" onClick={onNew}>
          + 新建对话
        </button>
        <button className="settings-btn" onClick={onOpenSettings}>
          ⚙ 设置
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
```

注意:`import type { ConversationSummary } from '../../preload'` —— 渲染进程从 `src/renderer/src` 到 `src/preload` 的相对路径为 `../../preload`,TS 经 `tsconfig.web.json` 的 include 可解析 `src/preload/index.d.ts`。

- [ ] **Step 3: 组件 ChatView**

`src/renderer/src/components/ChatView.tsx`:

```tsx
import { FormEvent, useState } from 'react'
import type { Conversation } from '../../preload'

interface Props {
  conversation: Conversation | null
  streaming: string
  isStreaming: boolean
  error: string | null
  onSend: (content: string) => void
  onStop: () => void
  onOpenSettings: () => void
}

export default function ChatView({ conversation, streaming, isStreaming, error, onSend, onStop, onOpenSettings }: Props) {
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
```

- [ ] **Step 4: 组件 SettingsModal**

`src/renderer/src/components/SettingsModal.tsx`:

```tsx
import { FormEvent, useEffect, useState } from 'react'
import type { AppConfig } from '../../preload'

interface Props {
  onClose: () => void
}

const EMPTY: AppConfig = { apiKey: '', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' }

export default function SettingsModal({ onClose }: Props) {
  const [form, setForm] = useState<AppConfig>(EMPTY)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    window.api.getSettings().then(setForm)
  }, [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    await window.api.saveSettings(form)
    setSaved(true)
    setTimeout(onClose, 800)
  }

  return (
    <div className="modal-mask" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>设置</h2>
        <form onSubmit={submit}>
          <label>
            API Key
            <input
              type="password"
              value={form.apiKey}
              onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
              placeholder="sk-..."
            />
          </label>
          <label>
            Base URL
            <input
              type="text"
              value={form.baseUrl}
              onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
              placeholder="https://api.openai.com/v1"
            />
          </label>
          <label>
            模型
            <input
              type="text"
              value={form.model}
              onChange={(e) => setForm({ ...form, model: e.target.value })}
              placeholder="gpt-4o-mini"
            />
          </label>
          <div className="modal-actions">
            <button type="button" onClick={onClose}>
              取消
            </button>
            <button type="submit">{saved ? '已保存' : '保存'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}
```

- [ ] **Step 5: 重写 App.tsx 与 main.tsx**

`src/renderer/src/App.tsx`:

```tsx
import { useCallback, useEffect, useRef, useState } from 'react'
import Sidebar from './components/Sidebar'
import ChatView from './components/ChatView'
import SettingsModal from './components/SettingsModal'
import type { Conversation, ConversationSummary } from '../../preload'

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
    const offError = window.api.onChatError(({ error: e }) => {
      streamingRef.current = ''
      setStreaming('')
      setStreamingId(null)
      setError(e.message)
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
```

修改 `src/renderer/src/main.tsx`,在 `import App from './App'` 之后加一行:

```tsx
import './styles.css'
```

- [ ] **Step 6: 验证类型检查与构建**

Run: `npm run typecheck`
Expected: 无错误退出。

Run: `npm run build`
Expected: 构建成功,renderer 产物包含完整 UI。

- [ ] **Step 7: 提交**

```bash
git add src/renderer
git commit -m "feat: build chat UI"
```

---

### Task 6: 冒烟验证与 README

**Files:**
- Create: `README.md`

**Interfaces:**
- Consumes: 全部已完成代码。
- Produces: 项目说明文档 + 冒烟验证结论。

- [ ] **Step 1: 编写 README**

`README.md`:

```markdown
# AI Chat App

基于 Electron + React + TypeScript 的 AI 聊天桌面软件骨架。

## 功能

- 会话管理:新建 / 切换 / 删除对话
- 流式聊天:OpenAI 兼容 API,回复打字机效果,可中途停止
- 设置面板:API Key / Base URL / 模型,配置保存在主进程
- 本地持久化:会话与配置以 JSON 存储在系统 userData 目录

## 技术架构

主进程代理模式:AI 调用与数据存储都在主进程,渲染进程通过 preload 暴露的 `window.api` 白名单调用 IPC,不接触 Node API 与 API Key。

## 快速开始

```bash
npm install
npm run dev
```

首次使用点击「⚙ 设置」,填写 OpenAI 兼容服务的 API Key、Base URL 与模型名,例如:

| 服务 | Base URL | 模型示例 |
|---|---|---|
| OpenAI | https://api.openai.com/v1 | gpt-4o-mini |
| DeepSeek | https://api.deepseek.com/v1 | deepseek-chat |
| Ollama(本地) | http://localhost:11434/v1 | llama3 |

## 脚本

| 命令 | 说明 |
|---|---|
| `npm run dev` | 开发模式(热更新) |
| `npm run build` | 构建产物到 `out/` |
| `npm run start` | 预览构建产物 |
| `npm test` | 运行 vitest 单元测试 |
| `npm run typecheck` | 主进程与渲染进程类型检查 |

## 目录结构

```
src/
├─ main/          # 主进程:窗口、IPC、services(ai / storage)
├─ preload/       # contextBridge 桥与 window.api 类型声明
└─ renderer/      # React 聊天界面
```

## 已知限制(骨架阶段)

- 不支持 Markdown 渲染 / 代码高亮
- 不支持多模型切换、会话搜索、导入导出
- 未配置打包分发(electron-builder)
```

- [ ] **Step 2: 全量自动化验证**

Run: `npm run typecheck`
Expected: 无错误退出。

Run: `npm test`
Expected: 全部 20 个用例通过。

Run: `npm run build`
Expected: 构建成功。

- [ ] **Step 3: 手动冒烟(需用户在有显示器的环境执行)**

Run: `npm run dev`
验证清单:
1. 窗口正常打开,显示「AI Chat」界面;
2. 点击「+ 新建对话」,左侧出现会话,右侧出现空状态提示;
3. 点击「⚙ 设置」,填写 API Key / Base URL / 模型,保存后弹窗关闭;
4. 输入消息发送:用户消息立即出现,AI 回复流式逐字显示(打字机效果);
5. 回复期间点击「停止」,流式输出终止;
6. 重启应用,会话列表与历史消息仍在(JSON 持久化生效);
7. 关闭会话、删除会话功能正常。

若本环境无显示器,此项由用户在本机执行,结果记录到 README 或后续沟通。

- [ ] **Step 4: 提交**

```bash
git add README.md
git commit -m "docs: add README"
```

---

## Self-Review(已执行)

**Spec coverage:** 设计文档各节均已映射——进程架构/安全(§3、§8)→ Task 1;storage service(§5.1)→ Task 2;ai service(§5.1)→ Task 3;IPC 通道表与 preload(§5.2)→ Task 4;UI 组件(§5.3)→ Task 5;数据流与错误处理(§6、§7)→ Task 4 runChat + ChatError 编码;测试(§9)→ Task 2/3/4 vitest + Task 6 冒烟;README 记录非目标(§10)。

**Placeholder scan:** 所有代码步骤均为完整可执行代码,无 TBD/TODO/"补充错误处理"类占位。

**Type consistency:** `createStorage` 返回 `Storage` 接口贯穿 Task 2/4;`ChatError.code` 联合类型在 Task 3/4 一致;`window.api` 方法名与 IPC 通道名一一对应(`listConversations` ↔ `conversations:list` 等);`AppConfig`、`Message`、`Conversation`、`ConversationSummary` 类型在 storage、preload、renderer 三处一致。
