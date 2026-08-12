# 提示词拼接系统(模板/预设)实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在现有 AI 聊天骨架中新增「模板/预设」功能:独立全屏页管理有序提示词条目,发送时由主进程按模板拼接 messages 发给 OpenAI 兼容 API。

**Architecture:** 保持主进程代理模式。新增纯函数拼接引擎 `promptEngine.ts`(buildMessages + validateTemplate)与模板存储(JSON 文件),`runChat` 加载激活模板并调用 `buildMessages` 替代旧的「历史 + 输入」组装;渲染进程经 `window.api` 白名单调用模板 CRUD/激活 IPC,新增全屏 `TemplatesView` 页面编辑条目。

**Tech Stack:** Electron 43 / electron-vite 5 / React 19 + TypeScript / vitest 4 / openai SDK(均已有,零新增依赖)

## Global Constraints

- **零新增第三方依赖**;主进程代理模式不变(渲染进程不接触 Node API 与 API Key)。
- 类型统一从 `src/shared/types.ts` 导入(`Message`/`Conversation`/`AppConfig` 例外:主进程 `storage.ts` 自有一份,历史如此,勿合并)。
- 所有用户可见文案使用简体中文。
- 固定条目 `chat_history` / `user_input` 不可删除、不可改 role/内容,但可移动。
- 无激活模板或拼接结果为空时拒绝发送(`ERR_NO_TEMPLATE` / `ERR_EMPTY_TEMPLATE`),引导用户打开模板页。
- 测试用 vitest;凡 import electron 的模块需 `vi.mock('electron', ...)`(参考现有 `chat.test.ts`)。
- 每个任务结束提交一次 git;提交信息用 `feat:` / `test:` / `refactor:` 前缀。

---

### Task 1: 共享类型与错误码扩展

**Files:**
- Modify: `src/shared/types.ts`
- Modify: `src/main/services/ai.ts`

**Interfaces:**
- Produces: `PromptRole`、`PromptEntry`、`FixedEntryId`、`PromptTemplate`、`PromptTemplateSummary` 类型;`Api` 新增 7 个模板方法;`ChatErrorCode` 新增 3 个错误码。

- [ ] **Step 1: 在 `src/shared/types.ts` 末尾追加模板类型**

在 `Api` 接口之前插入:

```ts
export type PromptRole = 'system' | 'user' | 'assistant'

export interface PromptEntry {
  id: string            // 文本条目唯一 id
  role: PromptRole
  content: string
  kind: 'text'
}

export type FixedEntryId = 'chat_history' | 'user_input'

export interface PromptTemplate {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  // 有序引用:文本条目以 id 引用 entries,固定条目以 FixedEntryId 出现
  order: (string | FixedEntryId)[]
  entries: PromptEntry[]
}

export interface PromptTemplateSummary {
  id: string
  name: string
  updatedAt: number
}
```

- [ ] **Step 2: 扩展 `Api` 接口**

在 `Api` 接口的 `deleteConversation` 之后加入:

```ts
  listTemplates(): Promise<PromptTemplateSummary[]>
  getTemplate(id: string): Promise<PromptTemplate | null>
  createTemplate(): Promise<PromptTemplate>
  updateTemplate(template: PromptTemplate): Promise<void>
  deleteTemplate(id: string): Promise<void>
  setActiveTemplate(id: string | null): Promise<void>
  getActiveTemplate(): Promise<string | null>
```

- [ ] **Step 3: 扩展 `ChatErrorCode` 与 `ChatRequestMessage`**

`src/main/services/ai.ts` 中:

```ts
export interface ChatRequestMessage {
  // 拼接引擎会生成 system 消息,role 需覆盖三种角色(SDK 类型兼容)
  role: 'system' | 'user' | 'assistant'
  content: string
}
```

```ts
export type ChatErrorCode = 'ERR_NO_CONFIG' | 'ERR_API' | 'ERR_NETWORK' | 'ERR_CANCELLED' | 'ERR_NO_TEMPLATE' | 'ERR_EMPTY_TEMPLATE' | 'ERR_INVALID_TEMPLATE'
```

- [ ] **Step 4: 运行 typecheck 确认编译通过**

Run: `npm run typecheck`
Expected: 无错误(此时 storage 的 `AppConfig` 尚无 `activeTemplateId`,Task 3 会加;本步不改 storage,typecheck 应仍通过,因为 shared 与 storage 类型互不引用)

- [ ] **Step 5: Commit**

```bash
git add src/shared/types.ts src/main/services/ai.ts
git commit -m "feat: 添加模板类型与错误码"
```

---

### Task 2: 拼接引擎 promptEngine

**Files:**
- Create: `src/main/services/promptEngine.ts`
- Create: `src/main/services/promptEngine.test.ts`

**Interfaces:**
- Consumes: `ChatError`(来自 `./ai`)、`Message`(来自 `./storage`)、`PromptTemplate`/`FixedEntryId`(来自 `../../shared/types`)。
- Produces:
  - `export const FIXED_ENTRY_IDS: FixedEntryId[]`
  - `export function validateTemplate(template: PromptTemplate): void` — 非法抛 `ChatError('ERR_INVALID_TEMPLATE', ...)`
  - `export function buildMessages(template: PromptTemplate, history: Message[], userInput: string): { role: 'user' | 'assistant' | PromptRole; content: string }[]`

- [ ] **Step 1: 写失败测试**

创建 `src/main/services/promptEngine.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { buildMessages, validateTemplate } from './promptEngine'
import { ChatError } from './ai'
import type { Message } from './storage'
import type { PromptTemplate } from '../../shared/types'

function makeTemplate(overrides: Partial<PromptTemplate> = {}): PromptTemplate {
  return {
    id: 't1',
    name: '角色扮演',
    createdAt: 1,
    updatedAt: 1,
    order: ['chat_history', 'e1', 'user_input'],
    entries: [{ id: 'e1', role: 'system', content: '你是猫娘助手', kind: 'text' }],
    ...overrides
  }
}

const history: Message[] = [
  { id: 'm1', role: 'assistant', content: '你好', createdAt: 1 },
  { id: 'm2', role: 'user', content: '嗨', createdAt: 2 }
]

describe('buildMessages', () => {
  it('按 order 顺序拼接:chat_history 展开、文本条目原样、user_input 替换', () => {
    const msgs = buildMessages(makeTemplate(), history, '今天的天气?')
    expect(msgs).toEqual([
      { role: 'assistant', content: '你好' },
      { role: 'user', content: '嗨' },
      { role: 'system', content: '你是猫娘助手' },
      { role: 'user', content: '今天的天气?' }
    ])
  })

  it('chat_history 为空历史时展开为空', () => {
    const msgs = buildMessages(makeTemplate(), [], 'hi')
    expect(msgs).toEqual([
      { role: 'system', content: '你是猫娘助手' },
      { role: 'user', content: 'hi' }
    ])
  })

  it('order 为空时抛 ERR_EMPTY_TEMPLATE', () => {
    const t = makeTemplate({ order: [], entries: [] })
    expect(() => buildMessages(t, history, 'hi')).toThrowError(
      expect.objectContaining({ code: 'ERR_EMPTY_TEMPLATE' }) as Error
    )
  })

  // 注:不含「最终 messages 为空」用例——validateTemplate 强制 order 含 user_input,
  // user_input 必然生成一条消息,该分支不可达(实现保留防御检查,见 promptEngine.ts)

  it('缺少固定条目时抛 ERR_INVALID_TEMPLATE', () => {
    const t = makeTemplate({ order: ['e1'] })
    expect(() => buildMessages(t, history, 'hi')).toThrowError(
      expect.objectContaining({ code: 'ERR_INVALID_TEMPLATE' }) as Error
    )
  })

  it('文本条目 id 指向不存在条目时抛 ERR_INVALID_TEMPLATE', () => {
    const t = makeTemplate({ order: ['chat_history', 'nope', 'user_input'] })
    expect(() => buildMessages(t, history, 'hi')).toThrowError(
      expect.objectContaining({ code: 'ERR_INVALID_TEMPLATE' }) as Error
    )
  })
})

describe('validateTemplate', () => {
  it('合法模板不抛错', () => {
    expect(() => validateTemplate(makeTemplate())).not.toThrow()
  })

  it('名称为空时抛 ERR_INVALID_TEMPLATE', () => {
    expect(() => validateTemplate(makeTemplate({ name: '  ' }))).toThrowError(
      expect.objectContaining({ code: 'ERR_INVALID_TEMPLATE' }) as Error
    )
  })

  it('固定条目重复时抛 ERR_INVALID_TEMPLATE', () => {
    const t = makeTemplate({ order: ['chat_history', 'chat_history', 'user_input'] })
    expect(() => validateTemplate(t)).toThrowError(
      expect.objectContaining({ code: 'ERR_INVALID_TEMPLATE' }) as Error
    )
  })

  it('entries 内 id 重复时抛 ERR_INVALID_TEMPLATE', () => {
    const t = makeTemplate({
      entries: [
        { id: 'e1', role: 'system', content: 'a', kind: 'text' },
        { id: 'e1', role: 'user', content: 'b', kind: 'text' }
      ]
    })
    expect(() => validateTemplate(t)).toThrowError(
      expect.objectContaining({ code: 'ERR_INVALID_TEMPLATE' }) as Error
    )
  })

  it('ChatError 实例可被 instanceof 识别', () => {
    expect(new ChatError('ERR_INVALID_TEMPLATE', 'x') instanceof ChatError).toBe(true)
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/main/services/promptEngine.test.ts`
Expected: FAIL(`Cannot find module './promptEngine'`)

- [ ] **Step 3: 实现 `src/main/services/promptEngine.ts`**

```ts
import { ChatError } from './ai'
import type { Message } from './storage'
import type { ChatRequestMessage } from './ai'
import type { FixedEntryId, PromptEntry, PromptTemplate } from '../../shared/types'

export const FIXED_ENTRY_IDS: FixedEntryId[] = ['chat_history', 'user_input']

const VALID_ROLES: PromptEntry['role'][] = ['system', 'user', 'assistant']

export function validateTemplate(template: PromptTemplate): void {
  if (!template.name.trim()) {
    throw new ChatError('ERR_INVALID_TEMPLATE', '模板名称不能为空')
  }
  const fixedCount: Record<FixedEntryId, number> = { chat_history: 0, user_input: 0 }
  const seenEntryIds = new Set<string>()
  const entryIdSet = new Set(template.entries.map((e) => e.id))

  for (const e of template.entries) {
    if (e.kind !== 'text' || !VALID_ROLES.includes(e.role)) {
      throw new ChatError('ERR_INVALID_TEMPLATE', '条目 role 或类型不合法')
    }
    if (seenEntryIds.has(e.id)) {
      throw new ChatError('ERR_INVALID_TEMPLATE', `条目 id 重复: ${e.id}`)
    }
    seenEntryIds.add(e.id)
  }

  for (const item of template.order) {
    if (item === 'chat_history' || item === 'user_input') {
      fixedCount[item] += 1
      if (fixedCount[item] > 1) {
        throw new ChatError('ERR_INVALID_TEMPLATE', `固定条目 ${item} 重复`)
      }
    } else if (!entryIdSet.has(item)) {
      throw new ChatError('ERR_INVALID_TEMPLATE', `条目不存在: ${item}`)
    }
  }

  for (const f of FIXED_ENTRY_IDS) {
    if (fixedCount[f] !== 1) {
      throw new ChatError('ERR_INVALID_TEMPLATE', `缺少固定条目 ${f}`)
    }
  }
}

export function buildMessages(
  template: PromptTemplate,
  history: Message[],
  userInput: string
): ChatRequestMessage[] {
  if (template.order.length === 0) {
    throw new ChatError('ERR_EMPTY_TEMPLATE', '模板未生成任何消息')
  }
  validateTemplate(template)
  const entriesById = new Map(template.entries.map((e) => [e.id, e]))
  const messages: ChatRequestMessage[] = []
  for (const item of template.order) {
    if (item === 'chat_history') {
      for (const m of history) {
        messages.push({ role: m.role, content: m.content })
      }
    } else if (item === 'user_input') {
      messages.push({ role: 'user', content: userInput })
    } else {
      const entry = entriesById.get(item) as PromptEntry
      messages.push({ role: entry.role, content: entry.content })
    }
  }
  if (messages.length === 0) {
    throw new ChatError('ERR_EMPTY_TEMPLATE', '模板未生成任何消息')
  }
  return messages
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/main/services/promptEngine.test.ts`
Expected: PASS(11 个用例全绿)

- [ ] **Step 5: Commit**

```bash
git add src/main/services/promptEngine.ts src/main/services/promptEngine.test.ts
git commit -m "feat: 提示词拼接引擎 buildMessages 与 validateTemplate"
```

---

### Task 3: 模板存储与 activeTemplateId

**Files:**
- Modify: `src/main/services/storage.ts`
- Modify: `src/main/services/storage.test.ts`

**Interfaces:**
- Consumes: `PromptTemplate`/`PromptTemplateSummary`(来自 `../../shared/types`)。
- Produces(Storage 接口新增):
  - `listTemplates(): Promise<PromptTemplateSummary[]>`
  - `createTemplate(): Promise<PromptTemplate>` — 默认 `order = ['chat_history', 'user_input']`、`entries = []`、name `新模板`
  - `getTemplate(id: string): Promise<PromptTemplate | null>`
  - `updateTemplate(template: PromptTemplate): Promise<void>` — 写入时刷新 `updatedAt`
  - `deleteTemplate(id: string): Promise<void>`
  - `AppConfig` 增加 `activeTemplateId: string | null`;`DEFAULT_CONFIG` 增加 `activeTemplateId: null`

- [ ] **Step 1: 写失败测试(追加到 `src/main/services/storage.test.ts`)**

先更新现有 `saves and loads config` 用例(DEFAULT_CONFIG 新增 `activeTemplateId` 后,`loadConfig` 返回对象必含该键,原断言 `toEqual(cfg)` 会因键缺失失败):

```ts
  it('saves and loads config', async () => {
    const cfg = { apiKey: 'sk-test', baseUrl: 'http://localhost:11434/v1', model: 'llama3', activeTemplateId: 't1' }
    await storage.saveConfig(cfg)
    expect(await storage.loadConfig()).toEqual(cfg)
  })
```

在 `describe('storage', ...)` 块内追加模板用例:

```ts
  describe('templates', () => {
    it('creates template with default order and empty entries', async () => {
      const t = await storage.createTemplate()
      expect(t.name).toBe('新模板')
      expect(t.order).toEqual(['chat_history', 'user_input'])
      expect(t.entries).toEqual([])
    })

    it('lists templates sorted by updatedAt desc', async () => {
      const t1 = await storage.createTemplate()
      await new Promise((r) => setTimeout(r, 5))
      const t2 = await storage.createTemplate()
      await storage.updateTemplate({ ...t1, name: '改名' })
      const list = await storage.listTemplates()
      expect(list).toHaveLength(2)
      expect(list[0].name).toBe('改名')
      expect(list[1].id).toBe(t2.id)
    })

    it('gets template by id and null for missing', async () => {
      const t = await storage.createTemplate()
      expect((await storage.getTemplate(t.id))?.id).toBe(t.id)
      expect(await storage.getTemplate('nope')).toBeNull()
    })

    it('updateTemplate persists full template and bumps updatedAt', async () => {
      const t = await storage.createTemplate()
      const next = { ...t, name: '新名字', entries: [{ id: 'e1', role: 'system' as const, content: 'hi', kind: 'text' as const }] }
      await storage.updateTemplate(next)
      const got = await storage.getTemplate(t.id)
      expect(got?.name).toBe('新名字')
      expect(got?.entries[0].content).toBe('hi')
      expect(got!.updatedAt).toBeGreaterThanOrEqual(t.updatedAt)
    })

    it('deletes a template', async () => {
      const t = await storage.createTemplate()
      await storage.deleteTemplate(t.id)
      expect(await storage.getTemplate(t.id)).toBeNull()
      expect(await storage.listTemplates()).toHaveLength(0)
    })

    it('loadConfig includes activeTemplateId default null', async () => {
      const cfg = await storage.loadConfig()
      expect(cfg.activeTemplateId).toBeNull()
    })

    it('saveConfig persists activeTemplateId', async () => {
      const cfg = await storage.loadConfig()
      await storage.saveConfig({ ...cfg, activeTemplateId: 't1' })
      expect((await storage.loadConfig()).activeTemplateId).toBe('t1')
    })
  })
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/main/services/storage.test.ts`
Expected: FAIL(Storage 无模板方法、`activeTemplateId` 类型缺失)

- [ ] **Step 3: 实现 storage 扩展**

`src/main/services/storage.ts` 中:

1) 顶部 import 追加:

```ts
import type { PromptTemplate, PromptTemplateSummary } from '../../shared/types'
```

2) `AppConfig` 与 `DEFAULT_CONFIG` 增加字段:

```ts
export interface AppConfig {
  apiKey: string
  baseUrl: string
  model: string
  activeTemplateId: string | null
}

export const DEFAULT_CONFIG: AppConfig = {
  apiKey: '',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  activeTemplateId: null
}
```

3) `Storage` 接口追加:

```ts
  listTemplates(): Promise<PromptTemplateSummary[]>
  createTemplate(): Promise<PromptTemplate>
  getTemplate(id: string): Promise<PromptTemplate | null>
  updateTemplate(template: PromptTemplate): Promise<void>
  deleteTemplate(id: string): Promise<void>
```

4) 在 `configPath` 函数后追加路径辅助:

```ts
function templatesDir(dataDir: string): string {
  return join(dataDir, 'templates')
}

function templatePath(dataDir: string, id: string): string {
  if (id.includes('/') || id.includes('\\') || id.includes('..')) {
    throw new Error(`Invalid template id: ${id}`)
  }
  return join(templatesDir(dataDir), `${id}.json`)
}
```

5) 在 `createStorage` 内、`saveConfig` 之后追加实现:

```ts
  async function listTemplates(): Promise<PromptTemplateSummary[]> {
    const dir = templatesDir(dataDir)
    await fs.mkdir(dir, { recursive: true })
    const files = await fs.readdir(dir)
    const summaries: PromptTemplateSummary[] = []
    for (const file of files) {
      if (!file.endsWith('.json')) continue
      try {
        const raw = await fs.readFile(join(dir, file), 'utf-8')
        const t = JSON.parse(raw) as PromptTemplate
        summaries.push({ id: t.id, name: t.name, updatedAt: t.updatedAt })
      } catch {
        // 跳过损坏文件
      }
    }
    return summaries.sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async function createTemplate(): Promise<PromptTemplate> {
    const now = Date.now()
    const t: PromptTemplate = {
      id: randomUUID(),
      name: '新模板',
      createdAt: now,
      updatedAt: now,
      order: ['chat_history', 'user_input'],
      entries: []
    }
    await fs.mkdir(templatesDir(dataDir), { recursive: true })
    await fs.writeFile(templatePath(dataDir, t.id), JSON.stringify(t, null, 2), 'utf-8')
    return t
  }

  async function getTemplate(id: string): Promise<PromptTemplate | null> {
    try {
      const raw = await fs.readFile(templatePath(dataDir, id), 'utf-8')
      return JSON.parse(raw) as PromptTemplate
    } catch {
      return null
    }
  }

  async function updateTemplate(template: PromptTemplate): Promise<void> {
    const t = { ...template, updatedAt: Date.now() }
    await fs.mkdir(templatesDir(dataDir), { recursive: true })
    await fs.writeFile(templatePath(dataDir, t.id), JSON.stringify(t, null, 2), 'utf-8')
  }

  async function deleteTemplate(id: string): Promise<void> {
    await fs.rm(templatePath(dataDir, id), { force: true })
  }
```

6) return 对象追加:

```ts
    listTemplates,
    createTemplate,
    getTemplate,
    updateTemplate,
    deleteTemplate
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/main/services/storage.test.ts`
Expected: PASS(原有 10 个 + 新增 7 个用例全绿)

- [ ] **Step 5: Commit**

```bash
git add src/main/services/storage.ts src/main/services/storage.test.ts
git commit -m "feat: 模板 JSON 存储与 activeTemplateId 配置"
```

---

### Task 4: templates IPC 与 preload 桥

**Files:**
- Create: `src/main/ipc/templates.ts`
- Create: `src/main/ipc/templates.test.ts`
- Modify: `src/main/ipc/index.ts`
- Modify: `src/main/ipc/register.test.ts`
- Modify: `src/preload/index.ts`

**Interfaces:**
- Consumes: `Storage`、`validateTemplate`、`ChatError`、`PromptTemplate`(shared)。
- Produces: 通道 `templates:list` / `templates:get` / `templates:create` / `templates:update` / `templates:delete` / `templates:setActive` / `templates:getActive`;`window.api` 新增对应 7 个方法。

- [ ] **Step 1: 写失败测试 `src/main/ipc/templates.test.ts`**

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

import { registerTemplatesIpc } from './templates'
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
    listTemplates: vi.fn(),
    createTemplate: vi.fn(),
    getTemplate: vi.fn(),
    updateTemplate: vi.fn(),
    deleteTemplate: vi.fn(),
    ...overrides
  } as unknown as Storage
}

const validTemplate = {
  id: 't1',
  name: '角色',
  createdAt: 1,
  updatedAt: 1,
  order: ['chat_history', 'user_input'],
  entries: []
}

describe('templates ipc', () => {
  it('registers all template channels', () => {
    registerTemplatesIpc(fakeStorage())
    for (const ch of ['templates:list', 'templates:get', 'templates:create', 'templates:update', 'templates:delete', 'templates:setActive', 'templates:getActive']) {
      expect(handlers[ch]).toBeTypeOf('function')
    }
  })

  it('update rejects invalid template', async () => {
    registerTemplatesIpc(fakeStorage())
    await expect(
      (handlers['templates:update'] as (...a: unknown[]) => unknown)({}, { ...validTemplate, name: '  ' })
    ).rejects.toMatchObject({ code: 'ERR_INVALID_TEMPLATE' })
  })

  it('update persists valid template', async () => {
    const updateTemplate = vi.fn().mockResolvedValue(undefined)
    registerTemplatesIpc(fakeStorage({ updateTemplate }))
    await (handlers['templates:update'] as (...a: unknown[]) => unknown)({}, validTemplate)
    expect(updateTemplate).toHaveBeenCalledWith(validTemplate)
  })

  it('delete clears activeTemplateId when deleting the active template', async () => {
    const loadConfig = vi.fn().mockResolvedValue({ apiKey: '', baseUrl: '', model: '', activeTemplateId: 't1' })
    const saveConfig = vi.fn().mockResolvedValue(undefined)
    const deleteTemplate = vi.fn().mockResolvedValue(undefined)
    registerTemplatesIpc(fakeStorage({ loadConfig, saveConfig, deleteTemplate }))
    await (handlers['templates:delete'] as (...a: unknown[]) => unknown)({}, 't1')
    expect(saveConfig).toHaveBeenCalledWith(expect.objectContaining({ activeTemplateId: null }))
    expect(deleteTemplate).toHaveBeenCalledWith('t1')
  })

  it('delete does not clear activeTemplateId when deleting other template', async () => {
    const loadConfig = vi.fn().mockResolvedValue({ apiKey: '', baseUrl: '', model: '', activeTemplateId: 't1' })
    const saveConfig = vi.fn().mockResolvedValue(undefined)
    registerTemplatesIpc(fakeStorage({ loadConfig, saveConfig }))
    await (handlers['templates:delete'] as (...a: unknown[]) => unknown)({}, 't2')
    expect(saveConfig).not.toHaveBeenCalled()
  })

  it('setActive rejects missing template', async () => {
    const getTemplate = vi.fn().mockResolvedValue(null)
    registerTemplatesIpc(fakeStorage({ getTemplate }))
    await expect(
      (handlers['templates:setActive'] as (...a: unknown[]) => unknown)({}, 'nope')
    ).rejects.toMatchObject({ code: 'ERR_NO_TEMPLATE' })
  })

  it('setActive null clears activeTemplateId without lookup', async () => {
    const saveConfig = vi.fn().mockResolvedValue(undefined)
    registerTemplatesIpc(fakeStorage({ saveConfig }))
    await (handlers['templates:setActive'] as (...a: unknown[]) => unknown)({}, null)
    expect(saveConfig).toHaveBeenCalledWith(expect.objectContaining({ activeTemplateId: null }))
  })

  it('getActive returns activeTemplateId from config', async () => {
    const loadConfig = vi.fn().mockResolvedValue({ apiKey: '', baseUrl: '', model: '', activeTemplateId: 't9' })
    registerTemplatesIpc(fakeStorage({ loadConfig }))
    const id = await (handlers['templates:getActive'] as (...a: unknown[]) => unknown)({})
    expect(id).toBe('t9')
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/main/ipc/templates.test.ts`
Expected: FAIL(`Cannot find module './templates'`)

- [ ] **Step 3: 实现 `src/main/ipc/templates.ts`**

```ts
import { ipcMain } from 'electron'
import type { PromptTemplate } from '../../shared/types'
import type { Storage } from '../services/storage'
import { validateTemplate } from '../services/promptEngine'
import { ChatError } from '../services/ai'

export function registerTemplatesIpc(storage: Storage): void {
  ipcMain.handle('templates:list', () => storage.listTemplates())
  ipcMain.handle('templates:get', (_e, id: string) => storage.getTemplate(id))
  ipcMain.handle('templates:create', () => storage.createTemplate())

  ipcMain.handle('templates:update', async (_e, template: PromptTemplate) => {
    validateTemplate(template)
    await storage.updateTemplate(template)
  })

  ipcMain.handle('templates:delete', async (_e, id: string) => {
    const config = await storage.loadConfig()
    if (config.activeTemplateId === id) {
      await storage.saveConfig({ ...config, activeTemplateId: null })
    }
    await storage.deleteTemplate(id)
  })

  ipcMain.handle('templates:setActive', async (_e, id: string | null) => {
    if (id !== null) {
      const t = await storage.getTemplate(id)
      if (!t) throw new ChatError('ERR_NO_TEMPLATE', '模板不存在')
    }
    const config = await storage.loadConfig()
    await storage.saveConfig({ ...config, activeTemplateId: id })
  })

  ipcMain.handle('templates:getActive', async () => {
    const config = await storage.loadConfig()
    return config.activeTemplateId
  })
}
```

- [ ] **Step 4: 注册到 IPC 总入口 `src/main/ipc/index.ts`**

```ts
import { registerTemplatesIpc } from './templates'
```

并在 `registerIpcHandlers` 内追加:

```ts
  registerTemplatesIpc(storage)
```

- [ ] **Step 5: 更新 `src/main/ipc/register.test.ts`**

`fakeStorage` 追加模板方法:

```ts
    listTemplates: vi.fn(),
    createTemplate: vi.fn(),
    getTemplate: vi.fn(),
    updateTemplate: vi.fn(),
    deleteTemplate: vi.fn(),
```

并追加测试:

```ts
  it('registers all template channels', () => {
    registerTemplatesIpc(fakeStorage())
    for (const ch of ['templates:list', 'templates:get', 'templates:create', 'templates:update', 'templates:delete', 'templates:setActive', 'templates:getActive']) {
      expect(handlers[ch]).toBeTypeOf('function')
    }
  })
```

同时把 `registerTemplatesIpc` 加入 import。

- [ ] **Step 6: preload 桥(已在 Task 1 完成,仅验证)**

Task 1 因 `Api` 接口类型强制已提前添加 preload 桥(7 个模板方法调用 `ipcRenderer.invoke`)。此处只需确认 `src/preload/index.ts` 已包含以下方法,勿重复添加:

```ts
  listTemplates: () => ipcRenderer.invoke('templates:list'),
  getTemplate: (id: string) => ipcRenderer.invoke('templates:get', id),
  createTemplate: () => ipcRenderer.invoke('templates:create'),
  updateTemplate: (template: PromptTemplate) => ipcRenderer.invoke('templates:update', template),
  deleteTemplate: (id: string) => ipcRenderer.invoke('templates:delete', id),
  setActiveTemplate: (id: string | null) => ipcRenderer.invoke('templates:setActive', id),
  getActiveTemplate: () => ipcRenderer.invoke('templates:getActive'),
```

且 import 已含 `PromptTemplate`。

- [ ] **Step 7: 运行全部测试 + typecheck**

Run: `npm test`
Expected: 全部 PASS

Run: `npm run typecheck`
Expected: 无错误

- [ ] **Step 8: Commit**

```bash
git add src/main/ipc/templates.ts src/main/ipc/templates.test.ts src/main/ipc/index.ts src/main/ipc/register.test.ts src/preload/index.ts
git commit -m "feat: 模板 IPC 通道与 preload 桥"
```

---

### Task 5: runChat 接入模板拼接

**Files:**
- Modify: `src/main/ipc/chat.ts`
- Modify: `src/main/ipc/chat.test.ts`

**Interfaces:**
- Consumes: `buildMessages`(来自 `../services/promptEngine`)。
- Produces: 无新接口;`runChat` 行为变更——无激活模板抛 `ERR_NO_TEMPLATE`,拼接结果取代旧的「历史 + 输入」组装。

- [ ] **Step 1: 更新失败测试 `src/main/ipc/chat.test.ts`**

`fakeStorage` 追加:

```ts
    listTemplates: vi.fn(),
    createTemplate: vi.fn(),
    getTemplate: vi.fn(),
    updateTemplate: vi.fn(),
    deleteTemplate: vi.fn(),
```

新增用例(替换掉对旧历史组装方式的断言处,并新增 2 个):

```ts
  it('throws ERR_NO_TEMPLATE when no active template', async () => {
    const storage = fakeStorage({
      loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'x', model: 'm', activeTemplateId: null })
    })
    await expect(runChat({ storage, stream: vi.fn() as never }, fakeWc() as never, 'c1', 'hi')).rejects.toMatchObject({
      code: 'ERR_NO_TEMPLATE'
    })
  })

  it('throws ERR_NO_TEMPLATE when active template missing', async () => {
    const storage = fakeStorage({
      loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'x', model: 'm', activeTemplateId: 'gone' }),
      getTemplate: vi.fn().mockResolvedValue(null)
    })
    await expect(runChat({ storage, stream: vi.fn() as never }, fakeWc() as never, 'c1', 'hi')).rejects.toMatchObject({
      code: 'ERR_NO_TEMPLATE'
    })
  })
```

原有第一个用例改为带激活模板的配置与模板:

```ts
  it('saves user message, streams deltas, saves assistant reply, emits done', async () => {
    const template = {
      id: 't1',
      name: 't',
      createdAt: 1,
      updatedAt: 1,
      order: ['chat_history', 'user_input'],
      entries: []
    }
    const storage = fakeStorage({
      loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'http://x/v1', model: 'm', activeTemplateId: 't1' }),
      getTemplate: vi.fn().mockResolvedValue(template),
      getConversation: vi.fn().mockResolvedValue(conv)
    })
    // ...其余不变,最后断言 messages:
    const streamArg = stream.mock.calls[0][0] as { messages: { role: string; content: string }[] }
    expect(streamArg.messages).toEqual([
      { role: 'assistant', content: '之前回复' },
      { role: 'user', content: 'hello' }
    ])
  })
```

(注意:原用例的 `loadConfig` 不含 `activeTemplateId`,必须全部改为含 `activeTemplateId: 't1'` 的对象,否则会抛 `ERR_NO_TEMPLATE`。)

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/main/ipc/chat.test.ts`
Expected: FAIL(缺 `getTemplate` mock 与 `ERR_NO_TEMPLATE` 行为)

- [ ] **Step 3: 改造 `src/main/ipc/chat.ts`**

import 追加:

```ts
import { buildMessages } from '../services/promptEngine'
```

`runChat` 主体替换为:

```ts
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
  const templateId = config.activeTemplateId
  if (!templateId) {
    throw new ChatError('ERR_NO_TEMPLATE', '请先在模板页创建并激活一个模板')
  }
  const template = await storage.getTemplate(templateId)
  if (!template) {
    throw new ChatError('ERR_NO_TEMPLATE', '激活模板不存在,请重新选择')
  }
  const conversation = await storage.getConversation(conversationId)
  if (!conversation) {
    throw new ChatError('ERR_API', `会话不存在: ${conversationId}`)
  }

  // 拼接取代旧的「历史 + 本次输入」组装;chat_history 占位符引入历史,user_input 引入本次输入
  // 先校验并拼接(可能抛 ERR_*_TEMPLATE),成功后再落盘用户消息,避免无效模板留下孤儿消息
  const messages = buildMessages(template, conversation.messages, content)
  const userMessage = { id: crypto.randomUUID(), role: 'user' as const, content, createdAt: Date.now() }
  await storage.saveMessage(conversationId, userMessage)

  const fullText = await stream(
    { apiKey: config.apiKey, baseUrl: config.baseUrl, model: config.model, messages, signal },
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

- [ ] **Step 4: 运行全部测试 + typecheck**

Run: `npm test`
Expected: 全部 PASS

Run: `npm run typecheck`
Expected: 无错误

- [ ] **Step 5: Commit**

```bash
git add src/main/ipc/chat.ts src/main/ipc/chat.test.ts
git commit -m "feat: runChat 按激活模板拼接提示词"
```

---

### Task 6: 全屏模板编辑页 TemplatesView

**Files:**
- Create: `src/renderer/src/components/TemplatesView.tsx`
- Modify: `src/renderer/src/components/Sidebar.tsx`
- Modify: `src/renderer/src/App.tsx`
- Modify: `src/renderer/src/styles.css`

**Interfaces:**
- Consumes: `window.api.listTemplates / getTemplate / createTemplate / updateTemplate / deleteTemplate / setActiveTemplate / getActiveTemplate`;类型 `PromptTemplate`/`PromptEntry`/`FixedEntryId`(shared)。
- Produces: `TemplatesView({ onClose: () => void })` 组件;`Sidebar` 新增 `onOpenTemplates` prop;`App` 用 `showTemplates` 状态切换页面。

- [ ] **Step 1: 创建 `src/renderer/src/components/TemplatesView.tsx`**

```tsx
import { useEffect, useMemo, useState } from 'react'
import type { FixedEntryId, PromptEntry, PromptTemplate, PromptTemplateSummary } from '../../../shared/types'

interface Props {
  onClose: () => void
}

const FIXED_LABELS: Record<FixedEntryId, string> = {
  chat_history: 'chat_history(自动替换为对话历史)',
  user_input: 'user_input(自动替换为本次输入)'
}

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
                if (item === 'chat_history' || item === 'user_input') {
                  return (
                    <div key={item} className="entry-row entry-fixed">
                      <span className="entry-fixed-label">{FIXED_LABELS[item]}</span>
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
```

注意:`handleRename` 每次按键即时保存(规格已确认即时保存),名称被删空时会收到 `ERR_INVALID_TEMPLATE` 提示,继续输入后恢复,属预期行为。

- [ ] **Step 2: Sidebar 增加模板入口 `src/renderer/src/components/Sidebar.tsx`**

Props 增加 `onOpenTemplates: () => void`,并在「⚙ 设置」按钮后追加:

```tsx
        <button className="settings-btn" onClick={onOpenTemplates}>
          📋 模板
        </button>
```

- [ ] **Step 3: App.tsx 切换页面**

新增状态:

```tsx
  const [showTemplates, setShowTemplates] = useState(false)
```

Sidebar 传参追加 `onOpenTemplates={() => setShowTemplates(true)}`;渲染改为:

```tsx
  if (showTemplates) {
    return <TemplatesView onClose={() => setShowTemplates(false)} />
  }
  return (
    <div className="app">
      ...
    </div>
  )
```

(import `TemplatesView`。注意:ChatView 的 `onOpenTemplates` prop 属于 Task 7,本任务不传、不改 ChatView。)

- [ ] **Step 4: 样式 `src/renderer/src/styles.css` 追加**

```css
.templates-page {
  display: flex;
  height: 100%;
}

.tpl-sidebar {
  width: 240px;
  min-width: 240px;
  background: #ffffff;
  border-right: 1px solid #e5e6eb;
  display: flex;
  flex-direction: column;
}

.tpl-sidebar-header {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-bottom: 1px solid #e5e6eb;
}

.tpl-sidebar-header h2 {
  font-size: 16px;
}

.tpl-list {
  list-style: none;
  overflow-y: auto;
  flex: 1;
}

.tpl-item {
  padding: 8px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  border-bottom: 1px solid #f0f1f3;
}

.tpl-item.active {
  background: #e8f0fe;
}

.tpl-name {
  border: none;
  background: none;
  text-align: left;
  font-size: 14px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
}

.tpl-active-mark {
  color: #16a34a;
  font-size: 12px;
}

.tpl-actions {
  display: flex;
  gap: 8px;
}

.tpl-actions button {
  border: none;
  background: #f0f1f3;
  border-radius: 4px;
  padding: 2px 8px;
  font-size: 12px;
  cursor: pointer;
}

.tpl-footer {
  padding: 12px;
  border-top: 1px solid #e5e6eb;
}

.tpl-editor {
  flex: 1;
  display: flex;
  flex-direction: column;
  background: #fafbfc;
  padding: 20px;
  overflow-y: auto;
}

.tpl-empty {
  margin: auto;
  color: #9aa0a8;
}

.tpl-editor-header {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 16px;
}

.tpl-name-input {
  font-size: 18px;
  font-weight: 600;
  border: 1px solid #d6d8dc;
  border-radius: 6px;
  padding: 8px 10px;
  background: #fff;
  width: 320px;
}

.tpl-hint {
  font-size: 12px;
  color: #9aa0a8;
}

.tpl-entries {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.entry-row {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  background: #fff;
  border: 1px solid #e5e6eb;
  border-radius: 8px;
  padding: 10px;
}

.entry-row select {
  border: 1px solid #d6d8dc;
  border-radius: 6px;
  padding: 6px;
  font-size: 13px;
  min-width: 96px;
}

.entry-row textarea {
  flex: 1;
  resize: vertical;
  min-height: 60px;
  border: 1px solid #d6d8dc;
  border-radius: 6px;
  padding: 8px;
  font-size: 14px;
  font-family: inherit;
}

.entry-fixed {
  background: #f5f6f8;
  align-items: center;
}

.entry-fixed-label {
  flex: 1;
  font-size: 13px;
  color: #6b7280;
  font-family: Consolas, monospace;
}

.entry-actions {
  display: flex;
  gap: 4px;
}

.entry-actions button {
  border: 1px solid #d6d8dc;
  background: #fff;
  border-radius: 4px;
  width: 28px;
  height: 28px;
  cursor: pointer;
  font-size: 12px;
}

.entry-actions button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.entry-delete:hover {
  color: #d93026;
}

.add-entry-btn {
  align-self: flex-start;
  border: 1px dashed #c6cbd4;
  background: #fff;
  border-radius: 8px;
  padding: 8px 16px;
  cursor: pointer;
  font-size: 14px;
}
```

- [ ] **Step 5: typecheck + 冒烟**

Run: `npm run typecheck`
Expected: 无错误

Run: `npm run dev`(手动冒烟,可选):打开模板页 → 新建模板 → 添加/移动/删除条目 → 返回聊天 → 发送一条消息,确认按模板拼接生效(无激活模板时提示先建模板)。

- [ ] **Step 6: Commit**

```bash
git add src/renderer/src/components/TemplatesView.tsx src/renderer/src/components/Sidebar.tsx src/renderer/src/App.tsx src/renderer/src/styles.css
git commit -m "feat: 全屏模板编辑页 TemplatesView"
```

---

### Task 7: ChatView 模板错误引导与收尾验证

**Files:**
- Modify: `src/renderer/src/components/ChatView.tsx`

**Interfaces:**
- Consumes: `onOpenTemplates: () => void`(App 传入)。
- Produces: 无新接口;错误气泡在消息含「模板」时显示「去模板」按钮。

- [ ] **Step 1: 修改 `ChatView.tsx`**

Props 增加 `onOpenTemplates: () => void`;错误气泡分支改为:

```tsx
        {error && (
          <div className="msg error">
            {error}
            {error.includes('API Key') && <button onClick={onOpenSettings}>去设置</button>}
            {error.includes('模板') && <button onClick={onOpenTemplates}>去模板</button>}
          </div>
        )}
```

(函数签名解构处同步加 `onOpenTemplates`。)

- [ ] **Step 2: typecheck**

Run: `npm run typecheck`
Expected: 无错误(App.tsx 已传 `onOpenTemplates`)

- [ ] **Step 3: 全量验证**

Run: `npm test`
Expected: 全部 PASS

Run: `npm run typecheck`
Expected: 无错误

- [ ] **Step 4: Commit**

```bash
git add src/renderer/src/components/ChatView.tsx
git commit -m "feat: 模板缺失错误引导入口"
```

---

## 收尾检查

- [ ] `npm test` 全绿(promptEngine / storage / templates / chat / register 全部用例)
- [ ] `npm run typecheck` 主进程与渲染进程均无错误
- [ ] `npm run dev` 冒烟:模板页 CRUD、激活切换、按模板发送、无模板提示
- [ ] 更新 `README.md` 功能列表与 `docs/superpowers/specs/2026-08-12-prompt-template-design.md` 状态(若需)
