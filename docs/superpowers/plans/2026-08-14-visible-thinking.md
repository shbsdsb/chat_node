# 可见 AI 思考链实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在聊天界面实时展示并持久化保存 AI 模型的思考链(`delta.reasoning_content`),流式期间实时更新,历史消息可展开/收起查看。

**Architecture:** 在 `streamChat` 中并行解析 `reasoning_content` 与 `content`,经现有 `chat:delta` 通道(复用,payload 加可选 `thinking` 字段)推送到渲染进程;`Message` 增加可选 `thinking` 字段随会话落盘;store 独立累积 thinking 缓冲;`ChatView` 新增默认展开、可收起的「思考过程」区块。

**Tech Stack:** TypeScript / openai SDK ^7.4.0(流式 Chat Completions)/ zustand / React 19 / vitest 4。零新增第三方依赖。

## Global Constraints

- **零新增第三方依赖**(AGENTS.md);本计划不引入任何新依赖
- **用户可见文案一律简体中文**——思考链区块标题「思考过程」
- **类型下沉到各模块 `shared/`**:`Message` 在 `conversation.types.ts`、`ChatDeltaPayload` 在 `chat.types.ts`
- **测试全部在 `tests/**/*.test.ts`**;import electron 的模块必须 `vi.mock('electron', ...)`
- **openai SDK 7.x 的 `ChatCompletionChunk.Choice.Delta` 类型未声明 `reasoning_content`**(已核实 `node_modules/openai/resources/chat/completions/completions.d.ts`),运行时存在,须类型断言访问,禁止 `@ts-ignore`
- 日志沿用现有 `apiInfo` 开关,本功能不新增日志输出
- 思考链**不**拼入后续请求上下文(`buildMessages` 不改)

---

### Task 1: `streamChat` 解析 `reasoning_content`

**Files:**
- Modify: `src/modules/chat/main/services/ai.service.ts`
- Test: `tests/chat/ai.test.ts`

**Interfaces:**
- Consumes: 现有 `ChatOptions`(不变)
- Produces: `streamChat(opts: ChatOptions, onDelta: (delta: string) => void, onThinking?: (delta: string) => void): Promise<string>` —— 返回值不变(正文全文),thinking 增量经 `onThinking` 回调(缺省安全)

- [ ] **Step 1: 扩展 fakeStream 并写失败测试**

修改 `tests/chat/ai.test.ts`:`fakeStream` 支持同时携带 `content` 与 `reasoning_content` 的 chunk,并新增两个测试:

```ts
async function* fakeStream(chunks: Array<{ content?: string; reasoning_content?: string } | string>): AsyncGenerator<{ choices: { delta: { content?: string; reasoning_content?: string } }[] }> {
  for (const c of chunks) {
    if (typeof c === 'string') yield { choices: [{ delta: { content: c } }] }
    else yield { choices: [{ delta: c }] }
  }
}
```

在 `describe('streamChat')` 内新增:

```ts
it('streams reasoning_content into onThinking separately from content', async () => {
  mockCreate.mockResolvedValue(
    fakeStream([
      { reasoning_content: '先', content: '你' },
      { reasoning_content: '思考', content: '好' },
      { content: '!' }
    ])
  )
  const deltas: string[] = []
  const thinks: string[] = []
  const full = await streamChat(opts, (d) => deltas.push(d), (t) => thinks.push(t))
  expect(deltas).toEqual(['你', '好', '!'])
  expect(thinks).toEqual(['先', '思考'])
  expect(full).toBe('你好!')
})

it('skips chunks without reasoning_content and tolerates missing onThinking', async () => {
  mockCreate.mockResolvedValue(fakeStream([{ content: 'ok' }]))
  const thinks: string[] = []
  const full = await streamChat(opts, () => {}, (t) => thinks.push(t))
  expect(thinks).toEqual([])
  expect(full).toBe('ok')
  // onThinking 缺省(undefined)时安全:thinking 存在也不抛错
  mockCreate.mockResolvedValue(fakeStream([{ reasoning_content: 't', content: 'ok' }]))
  await expect(streamChat(opts, () => {})).resolves.toBe('ok')
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run tests/chat/ai.test.ts`
Expected: 新测试 FAIL(TS 编译错误:`streamChat` 无第三个参数,或运行时 third arg 被忽略)

- [ ] **Step 3: 实现解析**

修改 `src/modules/chat/main/services/ai.service.ts` 签名与循环体:

```ts
export async function streamChat(
  opts: ChatOptions,
  onDelta: (delta: string) => void,
  onThinking?: (delta: string) => void
): Promise<string> {
```

循环体替换:

```ts
    let full = ''
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta
      const content = delta?.content
      if (content) {
        full += content
        onDelta(content)
      }
      const thinking = (delta as { reasoning_content?: string | null }).reasoning_content
      if (thinking) onThinking?.(thinking)
    }
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run tests/chat/ai.test.ts`
Expected: 全部 PASS(含原有 4 个行为测试与 2 个日志开关测试)

- [ ] **Step 5: 提交**

```bash
git add src/modules/chat/main/services/ai.service.ts tests/chat/ai.test.ts
git commit -m "feat(chat): streamChat 解析 reasoning_content 经 onThinking 回调透出"
```

---

### Task 2: 消息模型 + IPC 透传与持久化

**Files:**
- Modify: `src/modules/conversations/shared/conversation.types.ts`
- Modify: `src/modules/chat/shared/chat.types.ts`
- Modify: `src/modules/chat/main/ipc/chat.handler.ts`
- Test: `tests/chat/chat.handler.test.ts`

**Interfaces:**
- Consumes: Task 1 的 `streamChat(opts, onDelta, onThinking?)`
- Produces: `Message.thinking?: string`(可选);`ChatDeltaPayload.thinking?: string`(可选);`runChat` 流回调第二路转发 `{ conversationId, thinking }`,assistant 消息带 `thinking` 字段落盘

- [ ] **Step 1: 写失败测试**

在 `tests/chat/chat.handler.test.ts` 新增:

```ts
it('forwards thinking deltas and saves thinking on assistant message', async () => {
  const deps = fakeDeps({
    settings: { loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'http://x/v1', model: 'm', activeTemplateId: 't1', activeWorldBookId: 'b1' }) },
    templates: { getTemplate: vi.fn().mockResolvedValue(template) },
    worldBooks: { getWorldBook: vi.fn().mockResolvedValue(worldBook) },
    conversations: { getConversation: vi.fn().mockResolvedValue(conv) }
  })
  const saveMessage = deps.conversations.saveMessage as ReturnType<typeof vi.fn>
  const wc = fakeWc()
  const stream = vi.fn(async (_o: unknown, _onDelta: (d: string) => void, onThinking?: (t: string) => void) => {
    onThinking?.('思')
    onThinking?.('考')
    return '回复'
  })

  await runChat({ ...deps, stream: stream as never }, wc as never, 'c1', 'hello')

  const deltas = wc.sent.filter((s) => s.channel === 'chat:delta')
  expect(deltas).toHaveLength(2)
  expect(deltas[0].payload).toEqual({ conversationId: 'c1', thinking: '思' })
  expect(deltas[1].payload).toEqual({ conversationId: 'c1', thinking: '考' })
  expect(saveMessage.mock.calls[1][1]).toMatchObject({ role: 'assistant', content: '回复', thinking: '思考' })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run tests/chat/chat.handler.test.ts`
Expected: 新测试 FAIL(无 thinking 转发,assistant 消息无 thinking 字段)

- [ ] **Step 3: 实现类型与透传**

`src/modules/conversations/shared/conversation.types.ts` — `Message` 增加字段:

```ts
export interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  thinking?: string
  createdAt: number
}
```

`src/modules/chat/shared/chat.types.ts`:

```ts
export interface ChatDeltaPayload {
  conversationId: string
  delta: string
  thinking?: string
}
```

`src/modules/chat/main/ipc/chat.handler.ts` — `runChat` 中累积 thinking 并透传、落盘:

```ts
  const startedAt = Date.now()
  let thinkingText = ''
  const fullText = await stream(
    { apiKey: config.apiKey, baseUrl: config.baseUrl, model: config.model, messages, signal },
    (delta) => wc.send(C.delta, { conversationId, delta }),
    (thinking) => {
      thinkingText += thinking
      wc.send(C.delta, { conversationId, thinking })
    }
  )
  log('info', '200', '后端', '前端', `回复完成 total=${Date.now() - startedAt}ms`)

  const assistantMessage = {
    id: crypto.randomUUID(),
    role: 'assistant' as const,
    content: fullText,
    thinking: thinkingText || undefined,
    createdAt: Date.now()
  }
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run tests/chat/chat.handler.test.ts`
Expected: 全部 PASS(原测试的 stream mock 不调用 `onThinking`,`thinking` 为 `undefined`,`toMatchObject` 不受影响)

- [ ] **Step 5: 提交**

```bash
git add src/modules/conversations/shared/conversation.types.ts src/modules/chat/shared/chat.types.ts src/modules/chat/main/ipc/chat.handler.ts tests/chat/chat.handler.test.ts
git commit -m "feat(chat): Message.thinking 持久化 + chat:delta payload 透传 thinking 增量"
```

---

### Task 3: store 增加 thinking 累积与清空

**Files:**
- Modify: `src/modules/chat/renderer/store/index.ts`
- Test: `tests/chat/chat.store.test.ts`

**Interfaces:**
- Consumes: Task 2 的 `ChatDeltaPayload`(`delta`/`thinking` 均可选出现)
- Produces: 导出 `thinkingBuf: Record<string, string>`(非响应式缓冲,与 `streamingBuf` 同模式);store 状态 `thinking: string`;`done`/`error` 时清空

- [ ] **Step 1: 写失败测试**

`tests/chat/chat.store.test.ts` 修改三处:

(a) listeners 类型与 `onChatDelta` mock 的 payload 类型增加 `thinking?: string`:

```ts
const listeners: { delta?: (p: { conversationId: string; delta?: string; thinking?: string }) => void; done?: (p: { conversationId: string }) => void; error?: (p: { conversationId: string; error: { code: string; message: string } }) => void } = {}
```

```ts
      onChatDelta: vi.fn((cb: (p: { conversationId: string; delta?: string; thinking?: string }) => void) => {
```

(b) import 与 beforeEach 清理增加 thinkingBuf:

```ts
import { streamingBuf, thinkingBuf, useChatStore } from '../../src/modules/chat/renderer/store'
```

```ts
    for (const k of Object.keys(streamingBuf)) delete streamingBuf[k]
    for (const k of Object.keys(thinkingBuf)) delete thinkingBuf[k]
    useChatStore.setState({ streaming: '', thinking: '', streamingId: null, error: null })
```

(c) afterEach 同步重置 thinking:

```ts
    useChatStore.setState({ streaming: '', thinking: '', streamingId: null, error: null })
```

(d) 新增测试:

```ts
it('accumulates thinking separately from streaming and clears on done', () => {
  useConversationStore.getState().setCurrentId('c1')
  unsubscribe = useChatStore.getState().subscribeStream()

  listeners.delta!({ conversationId: 'c1', delta: '你', thinking: '思' })
  expect(useChatStore.getState().thinking).toBe('思')
  expect(useChatStore.getState().streaming).toBe('你')

  // 纯 thinking chunk(delta 缺省)不改变 streaming
  listeners.delta!({ conversationId: 'c1', thinking: '考' })
  expect(useChatStore.getState().thinking).toBe('思考')
  expect(useChatStore.getState().streaming).toBe('你')

  listeners.done!({ conversationId: 'c1' })
  expect(useChatStore.getState().thinking).toBe('')
  expect(useChatStore.getState().streaming).toBe('')
})

it('non-current conversation thinking does not pollute current thinking', () => {
  useConversationStore.getState().setCurrentId('c1')
  unsubscribe = useChatStore.getState().subscribeStream()

  listeners.delta!({ conversationId: 'c2', thinking: '别人的思考' })
  expect(useChatStore.getState().thinking).toBe('')
})

it('error clears thinking', () => {
  useConversationStore.getState().setCurrentId('c1')
  unsubscribe = useChatStore.getState().subscribeStream()

  listeners.delta!({ conversationId: 'c1', thinking: '思' })
  listeners.error!({ conversationId: 'c1', error: { code: 'ERR_API', message: '网络错误' } })
  expect(useChatStore.getState().thinking).toBe('')
  expect(useChatStore.getState().streaming).toBe('')
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run tests/chat/chat.store.test.ts`
Expected: 新测试 FAIL(thinking 恒为初始值 / 类型错误 `thinking` 不存在)

- [ ] **Step 3: 实现 store 逻辑**

`src/modules/chat/renderer/store/index.ts` 修改:

```ts
// 流式累积缓冲:按会话隔离,多会话并发各自独立,互不污染/截断
// 非响应式内部缓冲(不触发渲染);导出便于测试清理
export const streamingBuf: Record<string, string> = {}
export const thinkingBuf: Record<string, string> = {}

interface ChatState {
  streaming: string
  thinking: string
  streamingId: string | null
  error: string | null
  setStreaming: (text: string) => void
  setStreamingId: (id: string | null) => void
  setError: (err: string | null) => void
  /** 订阅 chat:delta/done/error 事件;返回取消订阅函数。 */
  subscribeStream: () => () => void
}

export const useChatStore = create<ChatState>((set) => ({
  streaming: '',
  thinking: '',
  streamingId: null,
  error: null,
  setStreaming: (text) => set({ streaming: text }),
  setStreamingId: (id) => set({ streamingId: id }),
  setError: (err) => set({ error: err }),
  subscribeStream: () => {
    const currentId = () => useConversationStore.getState().currentId

    const offDelta = window.api.onChatDelta(({ conversationId, delta, thinking }) => {
      if (delta) streamingBuf[conversationId] = (streamingBuf[conversationId] ?? '') + delta
      if (thinking) thinkingBuf[conversationId] = (thinkingBuf[conversationId] ?? '') + thinking
      if (conversationId === currentId()) {
        set({
          streamingId: conversationId,
          streaming: streamingBuf[conversationId] ?? '',
          thinking: thinkingBuf[conversationId] ?? ''
        })
      }
    })
    const offDone = window.api.onChatDone(({ conversationId }) => {
      delete streamingBuf[conversationId]
      delete thinkingBuf[conversationId]
      if (conversationId === currentId()) {
        set({ streaming: '', thinking: '', streamingId: null })
      }
    })
    const offError = window.api.onChatError(({ conversationId, error: e }) => {
      delete streamingBuf[conversationId]
      delete thinkingBuf[conversationId]
      if (conversationId === currentId()) {
        set({ streaming: '', thinking: '', streamingId: null })
        if (e.code !== 'ERR_CANCELLED') set({ error: e.message })
      }
    })
    return () => {
      offDelta()
      offDone()
      offError()
    }
  }
}))
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run tests/chat/chat.store.test.ts`
Expected: 全部 PASS(原 5 个测试 + 新 3 个)

- [ ] **Step 5: 提交**

```bash
git add src/modules/chat/renderer/store/index.ts tests/chat/chat.store.test.ts
git commit -m "feat(chat): useChatStore 增加 thinking 累积缓冲与状态(delta/done/error 生命周期)"
```

---

### Task 4: ChatView 渲染思考链区块 + 样式 + App 接线

**Files:**
- Modify: `src/modules/chat/renderer/components/ChatView.tsx`
- Modify: `src/renderer/src/App.tsx`
- Modify: `src/renderer/src/styles.css`

**Interfaces:**
- Consumes: Task 3 的 store 状态 `thinking`;`Message.thinking?: string`
- Produces: `ChatView` 新 prop `thinking: string`(流式思考链文本);`ThinkingBlock` 组件(默认展开、可收起);历史消息与流式消息渲染思考链区块;`.thinking-block` 系列 CSS

- [ ] **Step 1: 实现 ChatView 渲染**

`src/modules/chat/renderer/components/ChatView.tsx`:

(a) Props 接口增加 `thinking: string`,解构加入:

```ts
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
```

```ts
export default function ChatView({ conversation, streaming, thinking, isStreaming, error, theme, onToggleTheme, onSend, onStop, onOpenSettings, onOpenTemplates, onOpenWorldBooks, onToggleSidebar }: Props) {
```

(b) 文件顶部新增 `ThinkingBlock` 组件(默认展开、可收起):

```tsx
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
```

(c) 历史消息渲染——assistant 消息带 `thinking` 时,气泡上方渲染区块:

```tsx
        {messages.map((m) => (
          <div key={m.id} className={`message-row ${m.role === 'user' ? 'right' : 'left'}`}>
            <div className="bubble-wrapper">
              {m.role === 'assistant' && m.thinking ? <ThinkingBlock text={m.thinking} /> : null}
              <div className={`bubble ${m.role === 'user' ? 'right' : 'left'}`}>{m.content}</div>
              <div className="timestamp">{formatTime(m.createdAt)}</div>
            </div>
          </div>
        ))}
```

(d) 流式消息渲染——thinking 显示在流式气泡上方:

```tsx
        {isStreaming && streaming && (
          <div className="message-row left">
            <div className="bubble-wrapper">
              {thinking && <ThinkingBlock text={thinking} />}
              <div className="bubble left">{streaming}</div>
            </div>
          </div>
        )}
```

- [ ] **Step 2: App 接线**

`src/renderer/src/App.tsx`:

```tsx
  const streaming = useChatStore((s) => s.streaming)
  const thinking = useChatStore((s) => s.thinking)
  const streamingId = useChatStore((s) => s.streamingId)
  const error = useChatStore((s) => s.error)
  const subscribeStream = useChatStore((s) => s.subscribeStream)
```

`<ChatView ...>` 增加 prop:

```tsx
        conversation={current}
        streaming={streaming}
        thinking={thinking}
        isStreaming={streamingId === currentId && currentId !== null}
```

- [ ] **Step 3: 追加样式**

`src/renderer/src/styles.css` 末尾(或 `.typing-indicator` 相关区块后)追加:

```css
/* 思考链区块(可见 AI 思考过程) */
.thinking-block {
  width: 100%;
  margin-bottom: 8px;
  background-color: var(--bg-secondary);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  overflow: hidden;
  font-size: 13px;
}

.thinking-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  padding: 8px 12px;
  background: none;
  border: none;
  cursor: pointer;
  color: var(--text-secondary);
  font-size: 13px;
  text-align: left;
}

.thinking-title {
  font-weight: 600;
}

.thinking-arrow {
  font-size: 12px;
  color: var(--text-muted);
  transition: transform var(--transition);
}

.thinking-content {
  padding: 8px 12px 12px;
  color: var(--text-secondary);
  line-height: 1.6;
  white-space: pre-wrap;
  word-wrap: break-word;
  word-break: break-word;
  border-top: 1px solid var(--border);
  max-height: 320px;
  overflow-y: auto;
}
```

- [ ] **Step 4: 验证**

Run: `npm run typecheck`
Expected: PASS(主进程 + 渲染进程两个 tsconfig)

Run: `npm test`
Expected: 全部 PASS(存量 + Task 1-3 新增,渲染层无单测)

Run: `npm run build`
Expected: electron-vite 构建成功

- [ ] **Step 5: 提交**

```bash
git add src/modules/chat/renderer/components/ChatView.tsx src/renderer/src/App.tsx src/renderer/src/styles.css
git commit -m "feat(chat): 聊天界面渲染思考链区块(默认展开可收起),App 接线 thinking 状态"
```

---

## 验证清单(全部完成后)

- [ ] `npm run typecheck` 通过
- [ ] `npm test` 全绿(ai / store / handler 三层新增用例)
- [ ] `npm run build` 成功
- [ ] 手动冒烟(可选):配置 DeepSeek R1 类模型发送消息,流式期间思考链实时更新,完成后随消息持久化,重开会话仍可见,点「思考过程」可收起/展开
