# 可见 AI 思考链设计(可见 reasoning 内容)

日期:2026-08-14
状态:已确认

## 背景与目标

用户要求为 agent_node(Electron + React + TypeScript AI 聊天桌面应用)添加"可见 AI 思考链"功能:把模型在流式响应中输出的 reasoning 内容(思考链)实时展示在聊天界面,并随消息持久化保存。

经澄清确认:

- **目标模型**:DeepSeek / Qwen / Kimi 等 OpenAI 兼容 API,解析流式 chunk 的 `delta.reasoning_content` 字段(openai SDK 7.x 的 `ChatCompletionChunk.Choice.Delta` 类型未声明该字段,运行时存在,需类型断言)
- **显示方式**:思考链区块默认展开,用户可手动收起;流式期间实时更新
- **持久化**:思考链随 assistant 消息保存到会话文件,重新打开会话仍可见
- **回传**:思考链不拼入后续请求上下文(角色扮演场景下内部推理无回传价值,且各兼容 API 对历史消息 reasoning 字段格式支持不一)

## 现状

- 数据流:`renderer sendChat` → `runChat`(chat.handler.ts)→ `streamChat`(ai.service.ts,openai SDK `stream: true`)→ `chat:delta` 事件推送 content → `useChatStore` 累积 `streamingBuf` → `ChatView` 渲染流式气泡;完成后 `saveMessage` 持久化 `Message{id, role, content, createdAt}`,经 `chat:done` 通知
- `streamChat` 目前只读取 `chunk.choices[0]?.delta?.content`,忽略 reasoning 字段
- `Message`(conversation.types.ts)无思考字段;旧会话文件无该字段,天然兼容
- `chat.handler.test.ts` 已 mock electron,`ai.test.ts` / `chat.store.test.ts` 为纯单测

## 设计

### 1. 字段解析(`src/modules/chat/main/services/ai.service.ts`)

- `streamChat` 签名增加可选回调:

  ```ts
  export async function streamChat(
    opts: ChatOptions,
    onDelta: (delta: string) => void,
    onThinking?: (delta: string) => void
  ): Promise<string>
  ```

- 循环内对每个 chunk 并行读取两路(互不干扰):

  ```ts
  const delta = chunk.choices[0]?.delta
  const content = delta?.content
  if (content) { full += content; onDelta(content) }
  const thinking = (delta as { reasoning_content?: string | null })?.reasoning_content
  if (thinking) onThinking?.(thinking)
  ```

- 返回值不变(仍是正文全文);`ChatOptions` 不变;thinking 解析尽力而为,字段缺失/空值即跳过

### 2. 消息模型(`src/modules/conversations/shared/conversation.types.ts`)

```ts
export interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  thinking?: string   // 新增:assistant 消息的思考链(可选)
  createdAt: number
}
```

- `saveMessage` 不改:消息对象整体写 JSON,新字段自然落盘;旧数据无字段自动兼容,无需迁移

### 3. IPC 与类型(`chat.types.ts` / `chat.handler.ts` / `preload`)

- `ChatDeltaPayload` 增加可选 `thinking?: string`(本次思考链增量,模型无思考链时为 `undefined`)
- `runChat` 的流回调同时转发两路:

  ```ts
  const fullText = await stream(
    { apiKey, baseUrl, model, messages, signal },
    (delta) => wc.send(C.delta, { conversationId, delta }),
    (thinking) => wc.send(C.delta, { conversationId, thinking })
  )
  ```

  注:同一 `chat:delta` 通道转发 thinking 增量,payload 的 `delta` 与 `thinking` 至少一个非空,顺序天然保持
- 完成时 `assistantMessage` 携带累积的完整 thinking(非空才写入字段),随 `saveMessage` 持久化
- `ChatDonePayload` 不带 thinking:完成后 `handleSend` 调用 `getConversation` 刷新会话视图,历史消息自然包含 thinking;`chat:done` / `chat:error` payload 不变
- preload `onChatDelta` 透传 payload,无需改动

### 4. 渲染层

**store(`src/modules/chat/renderer/store/index.ts`)**:

- 新增非响应式缓冲 `thinkingBuf: Record<string, string>`(与 `streamingBuf` 同模式,按会话隔离)与响应式状态 `thinking: string`
- `chat:delta` 到达:thinking 增量并入 `thinkingBuf[conversationId]`,若为当前会话则 `set({ thinking })`
- `chat:done` / `chat:error`:清空 `thinkingBuf[conversationId]` 与 `thinking`(当前会话)

**UI(`src/modules/chat/renderer/components/ChatView.tsx` + `styles.css`)**:

- 新增 `ThinkingBlock` 子组件:`{ text: string }`,渲染思考链区块
  - 灰色/暗色底、小字、`pre-wrap` 保留换行
  - 标题「思考过程」+ 收起/展开按钮,**默认展开**,点击切换(组件内 `useState`,每条消息独立记忆)
  - 流式期间实时更新;无文本时不渲染
- 历史消息:assistant 消息且 `m.thinking` 非空时,气泡上方渲染 `ThinkingBlock`
- 流式消息:thinking 实时累积显示在流式气泡上方,完成后随会话刷新无缝过渡为历史消息

### 5. 错误处理与日志

- thinking 解析尽力而为,不新增错误码;`ERR_*` 行为不变
- 日志沿用现有 `apiInfo` 开关,不新增输出(避免日志膨胀);不触碰 `命令.md` 日志规范

### 6. 测试

- `tests/chat/ai.test.ts`:mock 流式 chunk 含 `reasoning_content`,验证 `onThinking` 收到增量且与 content 分离;无 thinking 的 chunk 不触发回调;`onThinking` 缺省时安全
- `tests/chat/chat.store.test.ts`:thinking 增量累积、会话切换隔离、`done`/`error` 清空 thinking
- `tests/chat/chat.handler.test.ts`:delta payload 带 `thinking` 字段透传 `wc.send`;完成时 assistant 消息含 thinking(用 mock service 验证)
- `npm run typecheck` + `npm test` + `npm run build` 全绿

## 非目标

- 不回传思考链作为后续请求上下文(`buildMessages` 不变)
- 不新增设置开关(有思考链即显示)
- 不解析 OpenAI o 系列 `reasoning` 字段(仅 `reasoning_content`)
- 不做数据迁移(旧消息无 `thinking` 字段自动兼容)
