# 提示词拼接系统(模板/预设)设计文档

- 日期:2026-08-12
- 技术栈:Electron + Node.js + React + TypeScript + electron-vite
- 状态:已获用户批准(分节确认:数据模型 / 拼接引擎 / IPC / UI / 错误处理与测试)
- 关联:基于 `命令.md`(提示词拼接系统概览)与骨架设计 `2026-08-11-ai-chat-app-design.md`

## 1. 目标

在现有 AI 聊天骨架(主进程代理架构)上,新增类似 SillyTavern 的**提示词条目**能力:提供独立全屏页面管理「模板/预设」,每个模板包含一组有序条目(每个条目有 `role` 与文本内容),发送消息时主进程按条目顺序把模板拼接成最终 messages 发给 OpenAI 兼容 API。两个固定条目 `chat_history`(对话历史)与 `user_input`(本次用户输入)作为占位符,拼接时替换为实际内容。

## 2. 需求要点(已与用户确认)

| 决策点 | 选择 | 理由 |
|---|---|---|
| 模板数量 | 模板库(多个预设),发送时用当前**激活模板** | 可新建/重命名/切换,满足多场景预设 |
| 占位符 | 仅两个固定条目:`chat_history`、`user_input` | 命令.md 明确要求,不做变量宏(YAGNI) |
| 固定条目 | 不可删除、不可改内容,但可在 `order` 中移动位置 | 保证每次发送必含历史与本次输入 |
| UI 入口 | 独立全屏页面 | 命令.md 要求「单开一页设置页面」,条目列表需要大空间 |
| 无模板行为 | **强制模板**:未激活/为空时拒绝发送并提示先建模板 | 用户明确选择 |
| 拼接位置 | 主进程(`prompt-engine` 纯函数) | 与主进程代理架构一致,可单测,安全边界不变 |

## 3. 数据模型(shared/types.ts 新增)

```ts
type PromptRole = 'system' | 'user' | 'assistant'

interface PromptEntry {
  id: string            // 文本条目唯一 id
  role: PromptRole
  content: string
  kind: 'text'
}

type FixedEntryId = 'chat_history' | 'user_input'

interface PromptTemplate {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  order: (string | FixedEntryId)[]  // 有序引用列表:文本条目以 id 引用 entries,固定条目以 FixedEntryId 出现
  entries: PromptEntry[]                 // 文本条目本体
}

interface PromptTemplateSummary {
  id: string
  name: string
  updatedAt: number
}
```

说明:

- 固定条目以 `FixedEntryId` 出现在 `order` 中,不存于 `entries`;
- `config.json` 增加 `activeTemplateId: string | null`;
- 存储位置:`userData/templates/<id>.json`(与 `userData/conversations/` 同级)。

## 4. 拼接引擎(主进程服务 promptEngine.ts)

纯函数,无副作用,可独立单测:

```ts
export function buildMessages(
  template: PromptTemplate,
  history: Message[],
  userInput: string
): ChatRequestMessage[]
```

拼接规则(按 `template.order` 顺序遍历):

- `chat_history` → 展开为 `history` 全部消息(role/content 原样;`history` 为空则展开为空);
- `user_input` → 生成 `{ role: 'user', content: userInput }`;
- 文本条目(按 id 从 `entries` 解析)→ 生成 `{ role: <条目 role>, content: <条目内容> }`;
- `order` 为空 → 抛 `ChatError('ERR_EMPTY_TEMPLATE')`;
- `order` 中固定条目缺失/重复、文本条目 id 重复或指向不存在的条目 → 抛 `ChatError('ERR_INVALID_TEMPLATE')`;
- 遍历结束后最终 messages 仍为空(例如 `order` 仅含 `chat_history` 且历史为空)→ 抛 `ChatError('ERR_EMPTY_TEMPLATE')`。

错误类型直接复用 `ai.ts` 的 `ChatError`,其 `ChatErrorCode` 扩展 `'ERR_NO_TEMPLATE' | 'ERR_EMPTY_TEMPLATE' | 'ERR_INVALID_TEMPLATE'`。

## 5. 发送链路改造(chat.ts / runChat)

改造后流程:

```
runChat:
  loadConfig → 校验 apiKey(ERR_NO_CONFIG)
  → activeTemplateId 为空或模板不存在 → 抛 ERR_NO_TEMPLATE
  → getTemplate(activeTemplateId) + getConversation(conversationId)
  → buildMessages(template, history, userInput) 得到最终 messages
  → streamChat(messages)
```

即:拼接完全替代旧的「会话历史 + 本次输入」组装逻辑;`chat_history` 占位符负责引入历史,`user_input` 负责引入本次输入。`chat:send` 签名不变。

## 6. IPC 通道与 preload 桥

新增 `src/main/ipc/templates.ts`,并在 `window.api` 白名单扩展:

| 通道 | 方向 | 说明 |
|---|---|---|
| `templates:list` | renderer → main | 列出全部模板摘要 |
| `templates:get` | renderer → main | 读取单个模板(order + entries) |
| `templates:create` | renderer → main | 新建模板,默认 `order = ['chat_history', 'user_input']`、`entries = []` |
| `templates:update` | renderer → main | 全量保存(名称 + order + entries),含校验 |
| `templates:delete` | renderer → main | 删除模板;若是激活模板则同步清空 `activeTemplateId` |
| `templates:setActive` | renderer → main | 设置激活模板 id |
| `templates:getActive` | renderer → main | 读取激活模板 id |

`shared/types.ts` 的 `Api` 接口同步增加对应方法;`src/preload/index.ts` 用 `ipcRenderer.invoke` 桥接。

## 7. UI(独立全屏页面 TemplatesView)

新增 `src/renderer/src/components/TemplatesView.tsx`,入口放主界面顶部(Sidebar「⚙ 设置」旁加「模板」按钮),App.tsx 以状态 `showTemplates` 控制切换。

**左栏 — 模板列表:**

- 列出全部模板(名称 + 激活标记);
- 「新建模板」按钮;
- 每行:「设为激活」、重命名、删除(删除激活模板时提示并清除激活状态)。

**右栏 — 条目编辑器(编辑当前选中模板):**

- 顶部模板名(可编辑);
- 条目列表按 `order` 排列,每行:
  - 文本条目:`role` 下拉(system/user/assistant)+ 文本域 + 上移/下移/删除;
  - 固定条目:`chat_history`、`user_input` 锁定行(灰显、无 role 下拉、无内容编辑,标签说明「自动替换为对话历史」/「自动替换为本次输入」),可上移/下移;
- 「添加条目」按钮(默认 role=system、空内容);
- 所有修改**即时保存**(调用 `templates:update`),不做未保存状态管理。

## 8. 错误处理

复用现有 `ChatError` 模式:

| 错误码 | 触发场景 | UI 表现 |
|---|---|---|
| `ERR_NO_TEMPLATE` | 无激活模板或激活模板已被删除 | 发送被拒,提示「请先在模板页创建并激活一个模板」 |
| `ERR_EMPTY_TEMPLATE` | 激活模板 `order` 为空,或拼接后最终 messages 为空 | 同上,提示模板未生成任何消息 |
| `ERR_INVALID_TEMPLATE` | `templates:update` 校验失败(名称空、固定条目缺失/重复、文本条目 id 重复) | 拒绝保存并返回错误提示 |
| 存储读写失败 | 模板 CRUD 失败 | IPC 返回错误,渲染进程提示,数据不静默丢失 |

## 9. 测试(vitest)

1. `promptEngine.test.ts` — 拼接顺序、`chat_history` 展开、`user_input` 替换、空模板报错、固定条目缺失/重复报错;
2. `storage.test.ts` 扩展 — 模板 CRUD、删除激活模板后 `activeTemplateId` 清空;
3. `templates.test.ts`(IPC 层)— 校验拒绝非法模板、激活/删除联动;
4. `chat.test.ts` 更新 — 无激活模板返回 `ERR_NO_TEMPLATE`;有模板时 `buildMessages` 结果进入 `streamChat`。

## 10. 非目标(本阶段不做)

- 变量宏({{user}}/{{char}} 等);
- 模板导出 / 导入;
- 按会话绑定模板;
- 上下文长度截断 / token 统计;
- 模板搜索。
