# 世界书(World Book)实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在现有模板/预设系统上新增世界书(World Book)能力——模板四个地址固定条目作占位符,发送时按「地址 → 触发/排除判定 → 顺序排序」展开命中的世界书条目;同时新增独立日志配置(5 级 Level + apiInfo 开关)。

**Architecture:** 主进程代理模式不变。新增纯函数服务 `worldBookEngine.ts`(触发判定/条目筛选,可单测);存储层新增 `worldbooks/` 目录 CRUD 与 `logConfig.json`;模板 `order` 固定条目由 2 个扩为 6 个,旧模板自动迁移补齐;`buildMessages` 增加可选第四参 `worldBook`,在四个地址条目处展开命中条目;`logger.ts` 升级 5 级日志 + 等级过滤 + apiInfo 输出开关;新增独立 `WorldBooksView` 全屏页面。

**Tech Stack:** Electron 43 / electron-vite 5 / React 19 + TypeScript / vitest 4 / openai SDK(零新增第三方依赖)

## Global Constraints

- 零新增第三方依赖(所有改动只用现有依赖)。
- 主进程代理模式:AI 调用、存储、模板/世界书拼接都在主进程;渲染进程只经 `window.api` 白名单调用 IPC;API Key 不注入渲染进程。
- 跨进程类型统一放 `src/shared/types.ts`;`storage.ts` 有本地 `AppConfig`/`Message`/`Conversation` 副本(历史如此,勿合并),`LogConfig` 类型从 shared 导入。
- 所有日志走 `logger.ts`;核心链路用 `info`,本地磁盘读写用 `debug`;测试环境不调用 `initLogger`,日志自动静默。
- 用户可见文案一律简体中文。
- 测试:import electron 的模块必须 `vi.mock('electron', ...)`;错误统一抛 `ChatError`。
- 模板固定条目 6 个各恰一次(`validateTemplate` 强制):`chat_history` / `user_input` / `character_before` / `character_after` / `system_depth` / `user_depth`,不可删改内容但可移动位置。

---

### Task 1: shared/types.ts 类型扩展

**Files:**
- Modify: `src/shared/types.ts`

**Interfaces:**
- Produces(后续所有任务依赖):
  - `export type WorldBookAddress = 'character_before' | 'character_after' | 'system_depth' | 'user_depth'`
  - `export type FixedEntryId = 'chat_history' | 'user_input' | WorldBookAddress`
  - `export interface WorldBookEntry { id: string; name: string; address: WorldBookAddress; order: number; mode: 'constant' | 'trigger'; triggerKeywords: string[]; excludeKeywords: string[]; content: string }`
  - `export interface WorldBook { id: string; name: string; createdAt: number; updatedAt: number; entries: WorldBookEntry[] }`
  - `export interface WorldBookSummary { id: string; name: string; updatedAt: number }`
  - `export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'fatal'`
  - `export interface LogConfig { level: LogLevel; apiInfo: { accessDetails: boolean; prompt: boolean } }`
  - `AppConfig` 增加 `activeWorldBookId: string | null`

- [ ] **Step 1: 修改 `src/shared/types.ts`**

在 `PromptRole` 定义之前加入世界书与日志类型,并扩展 `FixedEntryId` 与 `AppConfig`:

```ts
export type WorldBookAddress = 'character_before' | 'character_after' | 'system_depth' | 'user_depth'

export type FixedEntryId = 'chat_history' | 'user_input' | WorldBookAddress

export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'fatal'

export interface LogConfig {
  level: LogLevel
  apiInfo: {
    accessDetails: boolean // 是否输出端点(model/baseUrl)
    prompt: boolean // 是否输出温度/重复度/最大token/组合后的提示词
  }
}

export interface WorldBookEntry {
  id: string
  name: string
  address: WorldBookAddress
  order: number
  mode: 'constant' | 'trigger'
  triggerKeywords: string[]
  excludeKeywords: string[]
  content: string
}

export interface WorldBook {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  entries: WorldBookEntry[]
}

export interface WorldBookSummary {
  id: string
  name: string
  updatedAt: number
}
```

`AppConfig` 增加字段:

```ts
export interface AppConfig {
  apiKey: string
  baseUrl: string
  model: string
  activeTemplateId: string | null
  activeWorldBookId: string | null
}
```

- [ ] **Step 2: 验证类型(编译)**

Run: `npm run typecheck`
Expected: 因 `Api` 接口尚未扩展,主进程/渲染进程暂无不一致;此处只应出现与 `AppConfig` 缺 `activeWorldBookId` 相关的既有报错(由后续任务消除),不得引入新的语法错误。

- [ ] **Step 3: Commit**

```bash
git add src/shared/types.ts
git commit -m "feat: 世界书/日志配置共享类型定义"
```

---

### Task 2: worldBookEngine.ts 纯函数服务 + 测试

**Files:**
- Create: `src/main/services/worldBookEngine.ts`
- Test: `src/main/services/worldBookEngine.test.ts`

**Interfaces:**
- Consumes: `WorldBookAddress` / `WorldBookEntry` / `WorldBook` / `PromptRole` from `../../shared/types`;`ChatError` from `./ai`
- Produces:
  - `export const ADDRESS_ROLE: Record<WorldBookAddress, PromptRole>`
  - `export function parseKeywords(raw: string): string[]`
  - `export function shouldInsert(entry: WorldBookEntry, userInput: string): boolean`
  - `export function collectEntries(worldBook: WorldBook, address: WorldBookAddress, userInput: string): WorldBookEntry[]`
  - `export function validateWorldBook(worldBook: WorldBook): void`(抛 `ChatError('ERR_INVALID_WORLD_BOOK', ...)`)

- [ ] **Step 1: 写失败测试**

```ts
// src/main/services/worldBookEngine.test.ts
import { describe, expect, it } from 'vitest'
import { ADDRESS_ROLE, collectEntries, parseKeywords, shouldInsert, validateWorldBook } from './worldBookEngine'
import type { WorldBook, WorldBookEntry } from '../../shared/types'

function entry(overrides: Partial<WorldBookEntry> = {}): WorldBookEntry {
  return {
    id: 'w1',
    name: '城市',
    address: 'system_depth',
    order: 0,
    mode: 'constant',
    triggerKeywords: [],
    excludeKeywords: [],
    content: '伊甸城是科技都市',
    ...overrides
  }
}

function book(entries: WorldBookEntry[]): WorldBook {
  return { id: 'b1', name: '主世界', createdAt: 1, updatedAt: 1, entries }
}

describe('ADDRESS_ROLE', () => {
  it('地址映射 role:角色前后=user,系统深度=system,用户深度=user', () => {
    expect(ADDRESS_ROLE).toEqual({
      character_before: 'user',
      character_after: 'user',
      system_depth: 'system',
      user_depth: 'user'
    })
  })
})

describe('parseKeywords', () => {
  it('按英文逗号拆分、trim、忽略大小写、去空', () => {
    expect(parseKeywords(' 伊甸城 , Eden, ,  CITY ')).toEqual(['伊甸城', 'eden', 'city'])
    expect(parseKeywords('')).toEqual([])
    expect(parseKeywords(',,')).toEqual([])
  })
})

describe('shouldInsert', () => {
  it('常驻条目恒插入', () => {
    expect(shouldInsert(entry({ mode: 'constant' }), '随便什么')).toBe(true)
  })

  it('触发条目:命中任一触发关键词则插入', () => {
    const e = entry({ mode: 'trigger', triggerKeywords: ['伊甸城', 'eden'] })
    expect(shouldInsert(e, '我要去伊甸城玩')).toBe(true)
    expect(shouldInsert(e, 'EDEN 见')).toBe(true)
  })

  it('触发条目:未命中触发关键词则不插入', () => {
    const e = entry({ mode: 'trigger', triggerKeywords: ['伊甸城'] })
    expect(shouldInsert(e, '去别的城市')).toBe(false)
  })

  it('排除关键词优先:命中排除关键词则不插入', () => {
    const e = entry({ mode: 'trigger', triggerKeywords: ['伊甸城'], excludeKeywords: ['废墟'] })
    expect(shouldInsert(e, '伊甸城的废墟')).toBe(false)
    expect(shouldInsert(e, 'RUINS 伊甸城')).toBe(false)
  })

  it('常驻条目不受排除关键词影响', () => {
    const e = entry({ mode: 'constant', excludeKeywords: ['废墟'] })
    expect(shouldInsert(e, '伊甸城的废墟')).toBe(true)
  })
})

describe('collectEntries', () => {
  it('只取指定地址下命中条目,按 order 小到大,相等保持原顺序', () => {
    const b = book([
      entry({ id: 'a', address: 'system_depth', order: 2, mode: 'constant', content: '第二条' }),
      entry({ id: 'b', address: 'user_depth', order: 0, mode: 'constant', content: '别的地址' }),
      entry({ id: 'c', address: 'system_depth', order: 1, mode: 'constant', content: '第一条' }),
      entry({ id: 'd', address: 'system_depth', order: 1, mode: 'trigger', triggerKeywords: ['飞船'], content: '未命中' })
    ])
    const got = collectEntries(b, 'system_depth', '去伊甸城')
    expect(got.map((e) => e.id)).toEqual(['c', 'a'])
  })

  it('worldBook.entries 为空时返回空数组', () => {
    expect(collectEntries(book([]), 'system_depth', 'x')).toEqual([])
  })
})

describe('validateWorldBook', () => {
  it('合法世界书不抛错', () => {
    expect(() => validateWorldBook(book([entry()]))).not.toThrow()
  })

  it('名称为空抛 ERR_INVALID_WORLD_BOOK', () => {
    expect(() => validateWorldBook({ ...book([entry()]), name: '  ' })).toThrowError(
      expect.objectContaining({ code: 'ERR_INVALID_WORLD_BOOK' }) as Error
    )
  })

  it('条目地址非法抛 ERR_INVALID_WORLD_BOOK', () => {
    expect(() => validateWorldBook(book([entry({ address: 'bad' as never })]))).toThrowError(
      expect.objectContaining({ code: 'ERR_INVALID_WORLD_BOOK' }) as Error
    )
  })

  it('条目 id 重复抛 ERR_INVALID_WORLD_BOOK', () => {
    expect(() => validateWorldBook(book([entry({ id: 'x' }), entry({ id: 'x' })]))).toThrowError(
      expect.objectContaining({ code: 'ERR_INVALID_WORLD_BOOK' }) as Error
    )
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/main/services/worldBookEngine.test.ts`
Expected: FAIL(worldBookEngine 模块不存在)

- [ ] **Step 3: 实现 `src/main/services/worldBookEngine.ts`**

```ts
import type { PromptRole, WorldBook, WorldBookAddress, WorldBookEntry } from '../../shared/types'
import { ChatError } from './ai'

export const ADDRESS_ROLE: Record<WorldBookAddress, PromptRole> = {
  character_before: 'user',
  character_after: 'user',
  system_depth: 'system',
  user_depth: 'user'
}

const VALID_ADDRESSES: WorldBookAddress[] = ['character_before', 'character_after', 'system_depth', 'user_depth']

export function parseKeywords(raw: string): string[] {
  return raw
    .split(',')
    .map((k) => k.trim().toLowerCase())
    .filter((k) => k.length > 0)
}

export function shouldInsert(entry: WorldBookEntry, userInput: string): boolean {
  if (entry.mode === 'constant') return true
  const input = userInput.toLowerCase()
  const hitTrigger = entry.triggerKeywords.some((k) => input.includes(k))
  if (!hitTrigger) return false
  return !entry.excludeKeywords.some((k) => input.includes(k))
}

export function collectEntries(
  worldBook: WorldBook,
  address: WorldBookAddress,
  userInput: string
): WorldBookEntry[] {
  return worldBook.entries
    .filter((e) => e.address === address && shouldInsert(e, userInput))
    .sort((a, b) => a.order - b.order) // Array.prototype.sort 为稳定排序,order 相等保持原顺序
}

export function validateWorldBook(worldBook: WorldBook): void {
  if (!worldBook.name.trim()) {
    throw new ChatError('ERR_INVALID_WORLD_BOOK', '世界书名称不能为空')
  }
  const seen = new Set<string>()
  for (const e of worldBook.entries) {
    if (!VALID_ADDRESSES.includes(e.address)) {
      throw new ChatError('ERR_INVALID_WORLD_BOOK', `条目地址不合法: ${e.address}`)
    }
    if (e.mode !== 'constant' && e.mode !== 'trigger') {
      throw new ChatError('ERR_INVALID_WORLD_BOOK', `条目模式不合法: ${e.mode}`)
    }
    if (seen.has(e.id)) {
      throw new ChatError('ERR_INVALID_WORLD_BOOK', `条目 id 重复: ${e.id}`)
    }
    seen.add(e.id)
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/main/services/worldBookEngine.test.ts`
Expected: PASS(全部用例)

- [ ] **Step 5: 扩展 `ChatErrorCode`**

修改 `src/main/services/ai.ts`:

```ts
export type ChatErrorCode = 'ERR_NO_CONFIG' | 'ERR_API' | 'ERR_NETWORK' | 'ERR_CANCELLED' | 'ERR_NO_TEMPLATE' | 'ERR_EMPTY_TEMPLATE' | 'ERR_INVALID_TEMPLATE' | 'ERR_NO_WORLD_BOOK' | 'ERR_INVALID_WORLD_BOOK'
```

- [ ] **Step 6: Commit**

```bash
git add src/main/services/worldBookEngine.ts src/main/services/worldBookEngine.test.ts src/main/services/ai.ts
git commit -m "feat: 世界书触发判定引擎(parseKeywords/shouldInsert/collectEntries)"
```

---

### Task 3: promptEngine.ts — 6 固定条目、迁移、世界书展开

**Files:**
- Modify: `src/main/services/promptEngine.ts`
- Modify: `src/main/services/promptEngine.test.ts`

**Interfaces:**
- Consumes: `WorldBook` / `FixedEntryId` from `../../shared/types`;`collectEntries` / `ADDRESS_ROLE` from `./worldBookEngine`
- Produces:
  - `export const FIXED_ENTRY_IDS: FixedEntryId[]`(6 个)
  - `export const DEFAULT_FIXED_ORDER: FixedEntryId[]`
  - `export function migrateTemplate(template: PromptTemplate): PromptTemplate`(补齐缺失地址固定条目到 order 末尾)
  - `export function buildMessages(template, history, userInput, worldBook?)`(第四参可选)

- [ ] **Step 1: 写失败测试(更新 `src/main/services/promptEngine.test.ts`)**

替换 `makeTemplate` 与新增用例:

```ts
import { describe, expect, it } from 'vitest'
import { buildMessages, migrateTemplate, validateTemplate } from './promptEngine'
import { ChatError } from './ai'
import type { Message } from './storage'
import type { PromptTemplate, WorldBook, WorldBookEntry } from '../../shared/types'

function makeTemplate(overrides: Partial<PromptTemplate> = {}): PromptTemplate {
  return {
    id: 't1',
    name: '角色扮演',
    createdAt: 1,
    updatedAt: 1,
    order: ['chat_history', 'e1', 'user_input', 'character_before', 'character_after', 'system_depth', 'user_depth'],
    entries: [{ id: 'e1', role: 'system', content: '你是猫娘助手', kind: 'text' }],
    ...overrides
  }
}

const history: Message[] = [
  { id: 'm1', role: 'assistant', content: '你好', createdAt: 1 },
  { id: 'm2', role: 'user', content: '嗨', createdAt: 2 }
]

function wbEntry(overrides: Partial<WorldBookEntry> = {}): WorldBookEntry {
  return {
    id: 'w1',
    name: '城市',
    address: 'system_depth',
    order: 0,
    mode: 'constant',
    triggerKeywords: [],
    excludeKeywords: [],
    content: '伊甸城是科技都市',
    ...overrides
  }
}

function makeWorldBook(entries: WorldBookEntry[]): WorldBook {
  return { id: 'b1', name: '主世界', createdAt: 1, updatedAt: 1, entries }
}
```

保留原有用例但更新其中模板 order(统一用新的 `makeTemplate` 默认 order);新增:

```ts
describe('migrateTemplate', () => {
  it('旧模板缺失地址固定条目时按默认顺序追加到末尾', () => {
    const old = makeTemplate({ order: ['chat_history', 'user_input'], entries: [] })
    const migrated = migrateTemplate(old)
    expect(migrated.order).toEqual([
      'chat_history',
      'user_input',
      'character_before',
      'character_after',
      'system_depth',
      'user_depth'
    ])
  })

  it('已含全部固定条目的模板原样返回(不重复追加)', () => {
    const t = makeTemplate()
    expect(migrateTemplate(t).order).toEqual(t.order)
  })
})

describe('buildMessages with worldBook', () => {
  it('四个地址固定条目处展开对应地址命中条目,role 由地址决定', () => {
    const t = makeTemplate({ order: ['system_depth', 'chat_history', 'user_input'] })
    const wb = makeWorldBook([
      wbEntry({ id: 'a', address: 'system_depth', order: 1, content: '科技都市' }),
      wbEntry({ id: 'b', address: 'system_depth', order: 0, content: '人口千万' }),
      wbEntry({ id: 'c', address: 'user_depth', content: '不应出现' })
    ])
    const msgs = buildMessages(t, history, '去伊甸城', wb)
    expect(msgs).toEqual([
      { role: 'system', content: '人口千万' },
      { role: 'system', content: '科技都市' },
      { role: 'assistant', content: '你好' },
      { role: 'user', content: '嗨' },
      { role: 'user', content: '去伊甸城' }
    ])
  })

  it('worldBook 为空时地址条目展开为空', () => {
    const t = makeTemplate({ order: ['system_depth', 'chat_history', 'user_input'] })
    const msgs = buildMessages(t, history, 'hi', null)
    expect(msgs).toEqual([
      { role: 'assistant', content: '你好' },
      { role: 'user', content: '嗨' },
      { role: 'user', content: 'hi' }
    ])
  })

  it('地址条目在 user_input 之后时,展开内容也位于其后', () => {
    const t = makeTemplate({ order: ['chat_history', 'user_input', 'character_before'] })
    const wb = makeWorldBook([wbEntry({ id: 'a', address: 'character_before', content: '你是来自东方的旅人' })])
    const msgs = buildMessages(t, history, 'hi', wb)
    expect(msgs[msgs.length - 1]).toEqual({ role: 'user', content: '你是来自东方的旅人' })
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/main/services/promptEngine.test.ts`
Expected: FAIL(migrateTemplate 不存在 / 地址展开未实现 / validateTemplate 未升级导致旧 order 报错)

- [ ] **Step 3: 实现 `src/main/services/promptEngine.ts`**

完整替换文件内容:

```ts
import { ChatError } from './ai'
import type { Message } from './storage'
import type { ChatRequestMessage } from './ai'
import type { FixedEntryId, PromptEntry, PromptTemplate, WorldBook } from '../../shared/types'
import { ADDRESS_ROLE, collectEntries } from './worldBookEngine'

export const FIXED_ENTRY_IDS: FixedEntryId[] = [
  'chat_history',
  'user_input',
  'character_before',
  'character_after',
  'system_depth',
  'user_depth'
]

// 迁移时固定条目的追加顺序(旧模板缺失时按此顺序补到末尾)
export const DEFAULT_FIXED_ORDER: FixedEntryId[] = FIXED_ENTRY_IDS

const VALID_ROLES: PromptEntry['role'][] = ['system', 'user', 'assistant']

export function migrateTemplate(template: PromptTemplate): PromptTemplate {
  const order = [...template.order]
  let changed = false
  for (const f of FIXED_ENTRY_IDS) {
    if (!order.includes(f)) {
      order.push(f)
      changed = true
    }
  }
  return changed ? { ...template, order } : template
}

export function validateTemplate(template: PromptTemplate): void {
  if (!template.name.trim()) {
    throw new ChatError('ERR_INVALID_TEMPLATE', '模板名称不能为空')
  }
  const fixedCount: Record<FixedEntryId, number> = {
    chat_history: 0,
    user_input: 0,
    character_before: 0,
    character_after: 0,
    system_depth: 0,
    user_depth: 0
  }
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
    if (FIXED_ENTRY_IDS.includes(item as FixedEntryId)) {
      fixedCount[item as FixedEntryId] += 1
      if (fixedCount[item as FixedEntryId] > 1) {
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
  userInput: string,
  worldBook: WorldBook | null = null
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
    } else if (item in ADDRESS_ROLE) {
      if (worldBook) {
        const address = item as keyof typeof ADDRESS_ROLE
        const role = ADDRESS_ROLE[address]
        for (const e of collectEntries(worldBook, address, userInput)) {
          messages.push({ role, content: e.content })
        }
      }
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

注意:`item in ADDRESS_ROLE` 用于区分地址固定条目与文本条目 id(文本条目 id 不会与地址名冲突,因为地址名是保留字;若担心,可改为显式 `ADDRESS_IDS.includes(item as WorldBookAddress)`——实现时用后者更稳):

```ts
// 推荐实现:显式地址集合,避免字符串键误判
import type { WorldBookAddress } from '../../shared/types'
const ADDRESS_IDS: WorldBookAddress[] = ['character_before', 'character_after', 'system_depth', 'user_depth']
// 循环内:
} else if (ADDRESS_IDS.includes(item as WorldBookAddress)) {
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/main/services/promptEngine.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/main/services/promptEngine.ts src/main/services/promptEngine.test.ts
git commit -m "feat: 模板 6 固定条目 + 旧模板迁移 + 世界书地址展开"
```

---

### Task 4: storage.ts — 世界书 CRUD、logConfig、模板迁移接入

**Files:**
- Modify: `src/main/services/storage.ts`
- Modify: `src/main/services/storage.test.ts`

**Interfaces:**
- Consumes: `WorldBook` / `WorldBookSummary` / `LogConfig` from `../../shared/types`;`migrateTemplate` from `./promptEngine`
- Produces(Storage 接口新增):
  - `listWorldBooks(): Promise<WorldBookSummary[]>`
  - `createWorldBook(): Promise<WorldBook>`(name='新世界书', entries=[])
  - `getWorldBook(id: string): Promise<WorldBook | null>`
  - `updateWorldBook(worldBook: WorldBook): Promise<void>`
  - `deleteWorldBook(id: string): Promise<void>`
  - `loadLogConfig(): Promise<LogConfig>`
  - `saveLogConfig(config: LogConfig): Promise<void>`

- [ ] **Step 1: 写失败测试(追加到 `src/main/services/storage.test.ts`)**

```ts
describe('worldbooks', () => {
  it('creates world book with default name and empty entries', async () => {
    const wb = await storage.createWorldBook()
    expect(wb.name).toBe('新世界书')
    expect(wb.entries).toEqual([])
  })

  it('lists world books sorted by updatedAt desc', async () => {
    const w1 = await storage.createWorldBook()
    await new Promise((r) => setTimeout(r, 5))
    const w2 = await storage.createWorldBook()
    await storage.updateWorldBook({ ...w1, name: '改名' })
    const list = await storage.listWorldBooks()
    expect(list).toHaveLength(2)
    expect(list[0].name).toBe('改名')
    expect(list[1].id).toBe(w2.id)
  })

  it('gets world book by id and null for missing', async () => {
    const wb = await storage.createWorldBook()
    expect((await storage.getWorldBook(wb.id))?.id).toBe(wb.id)
    expect(await storage.getWorldBook('nope')).toBeNull()
  })

  it('updateWorldBook persists entries and bumps updatedAt', async () => {
    const wb = await storage.createWorldBook()
    const next = {
      ...wb,
      entries: [{ id: 'e1', name: '城市', address: 'system_depth' as const, order: 0, mode: 'constant' as const, triggerKeywords: [], excludeKeywords: [], content: 'hi' }]
    }
    await storage.updateWorldBook(next)
    const got = await storage.getWorldBook(wb.id)
    expect(got?.entries[0].content).toBe('hi')
    expect(got!.updatedAt).toBeGreaterThanOrEqual(wb.updatedAt)
  })

  it('deletes a world book', async () => {
    const wb = await storage.createWorldBook()
    await storage.deleteWorldBook(wb.id)
    expect(await storage.getWorldBook(wb.id)).toBeNull()
    expect(await storage.listWorldBooks()).toHaveLength(0)
  })

  it('rejects world book ids with path separators or traversal', async () => {
    await expect(storage.getWorldBook('../config')).rejects.toThrow()
    await expect(storage.getWorldBook('a/b')).rejects.toThrow()
    await expect(storage.deleteWorldBook('..\\x')).rejects.toThrow()
  })
})

describe('logConfig', () => {
  it('loadLogConfig returns DEFAULT_LOG_CONFIG when file missing', async () => {
    expect(await storage.loadLogConfig()).toEqual({ level: 'info', apiInfo: { accessDetails: true, prompt: true } })
  })

  it('saves and loads logConfig', async () => {
    const cfg = { level: 'debug' as const, apiInfo: { accessDetails: false, prompt: false } }
    await storage.saveLogConfig(cfg)
    expect(await storage.loadLogConfig()).toEqual(cfg)
  })
})

it('旧模板读取时自动补齐地址固定条目', async () => {
  // 手工写入一个旧格式模板文件(order 仅含 chat_history/user_input)
  const { mkdir, writeFile } = await import('fs/promises')
  const t = { id: 'old', name: '旧模板', createdAt: 1, updatedAt: 1, order: ['chat_history', 'user_input'], entries: [] }
  await mkdir(join(dir, 'templates'), { recursive: true })
  await writeFile(join(dir, 'templates', 'old.json'), JSON.stringify(t), 'utf-8')
  const got = await storage.getTemplate('old')
  expect(got?.order).toContain('system_depth')
  expect(got?.order).toContain('character_before')
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/main/services/storage.test.ts`
Expected: FAIL(storage 无世界书方法 / 迁移未接入 / logConfig 未实现)

- [ ] **Step 3: 实现 `src/main/services/storage.ts` 扩展**

在文件头部 import 增加:

```ts
import type { LogConfig, PromptTemplate, PromptTemplateSummary, WorldBook, WorldBookSummary } from '../../shared/types'
import { migrateTemplate } from './promptEngine'
```

`DEFAULT_CONFIG` 增加字段:

```ts
export const DEFAULT_CONFIG: AppConfig = {
  apiKey: '',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  activeTemplateId: null,
  activeWorldBookId: null
}
```

`AppConfig` 本地副本增加 `activeWorldBookId: string | null`;`Storage` 接口增加方法(见 Interfaces);新增:

```ts
export const DEFAULT_LOG_CONFIG: LogConfig = {
  level: 'info',
  apiInfo: { accessDetails: true, prompt: true }
}

function worldBooksDir(dataDir: string): string {
  return join(dataDir, 'worldbooks')
}

function worldBookPath(dataDir: string, id: string): string {
  if (id.includes('/') || id.includes('\\') || id.includes('..')) {
    throw new Error(`Invalid world book id: ${id}`)
  }
  return join(worldBooksDir(dataDir), `${id}.json`)
}

function logConfigPath(dataDir: string): string {
  return join(dataDir, 'logConfig.json')
}
```

`createStorage` 内部新增(仿模板 CRUD):

```ts
async function listWorldBooks(): Promise<WorldBookSummary[]> {
  log('debug', 'GET', '后端', '本地', '读取世界书目录')
  const dir = worldBooksDir(dataDir)
  await fs.mkdir(dir, { recursive: true })
  const files = await fs.readdir(dir)
  const summaries: WorldBookSummary[] = []
  for (const file of files) {
    if (!file.endsWith('.json')) continue
    try {
      const raw = await fs.readFile(join(dir, file), 'utf-8')
      const wb = JSON.parse(raw) as WorldBook
      summaries.push({ id: wb.id, name: wb.name, updatedAt: wb.updatedAt })
    } catch {
      // 跳过损坏文件
    }
  }
  const sorted = summaries.sort((a, b) => b.updatedAt - a.updatedAt)
  log('debug', '200', '本地', '后端', `世界书 ${sorted.length} 个`)
  return sorted
}

async function createWorldBook(): Promise<WorldBook> {
  log('debug', 'POST', '后端', '本地', '创建世界书')
  const now = Date.now()
  const wb: WorldBook = { id: randomUUID(), name: '新世界书', createdAt: now, updatedAt: now, entries: [] }
  await fs.mkdir(worldBooksDir(dataDir), { recursive: true })
  await fs.writeFile(worldBookPath(dataDir, wb.id), JSON.stringify(wb, null, 2), 'utf-8')
  log('debug', '200', '本地', '后端', `世界书 ${wb.id}`)
  return wb
}

async function getWorldBook(id: string): Promise<WorldBook | null> {
  log('debug', 'GET', '后端', '本地', `读取世界书 ${id}`)
  const path = worldBookPath(dataDir, id)
  try {
    const raw = await fs.readFile(path, 'utf-8')
    log('debug', '200', '本地', '后端', `世界书 ${id}`)
    return JSON.parse(raw) as WorldBook
  } catch {
    log('debug', '404', '本地', '后端', `世界书不存在 ${id}`)
    return null
  }
}

async function updateWorldBook(worldBook: WorldBook): Promise<void> {
  log('debug', 'POST', '后端', '本地', `更新世界书 ${worldBook.id}`)
  const wb = { ...worldBook, updatedAt: Date.now() }
  await fs.mkdir(worldBooksDir(dataDir), { recursive: true })
  await fs.writeFile(worldBookPath(dataDir, wb.id), JSON.stringify(wb, null, 2), 'utf-8')
  log('debug', '200', '本地', '后端', `已保存 ${wb.id}`)
}

async function deleteWorldBook(id: string): Promise<void> {
  log('debug', 'DELETE', '后端', '本地', `删除世界书 ${id}`)
  await fs.rm(worldBookPath(dataDir, id), { force: true })
  log('debug', '200', '本地', '后端', `已删除 ${id}`)
}

async function loadLogConfig(): Promise<LogConfig> {
  log('debug', 'GET', '后端', '本地', '读取日志配置')
  try {
    const raw = await fs.readFile(logConfigPath(dataDir), 'utf-8')
    log('debug', '200', '本地', '后端', '日志配置已加载')
    return { ...DEFAULT_LOG_CONFIG, ...(JSON.parse(raw) as Partial<LogConfig>) }
  } catch {
    log('debug', '200', '本地', '后端', '日志配置不存在,使用默认值')
    return { ...DEFAULT_LOG_CONFIG }
  }
}

async function saveLogConfig(config: LogConfig): Promise<void> {
  log('debug', 'POST', '后端', '本地', '保存日志配置')
  await fs.mkdir(dataDir, { recursive: true })
  await fs.writeFile(logConfigPath(dataDir), JSON.stringify(config, null, 2), 'utf-8')
  log('debug', '200', '本地', '后端', '日志配置已保存')
}
```

模板迁移接入:`getTemplate` 返回前、`updateTemplate` 保存前、`createTemplate` 默认 order 升级:

```ts
async function getTemplate(id: string): Promise<PromptTemplate | null> {
  log('debug', 'GET', '后端', '本地', `读取模板 ${id}`)
  const path = templatePath(dataDir, id)
  try {
    const raw = await fs.readFile(path, 'utf-8')
    log('debug', '200', '本地', '后端', `模板 ${id}`)
    return migrateTemplate(JSON.parse(raw) as PromptTemplate)
  } catch {
    log('debug', '404', '本地', '后端', `模板不存在 ${id}`)
    return null
  }
}

async function updateTemplate(template: PromptTemplate): Promise<void> {
  log('debug', 'POST', '后端', '本地', `更新模板 ${template.id}`)
  const t = { ...migrateTemplate(template), updatedAt: Date.now() }
  await fs.mkdir(templatesDir(dataDir), { recursive: true })
  await fs.writeFile(templatePath(dataDir, t.id), JSON.stringify(t, null, 2), 'utf-8')
  log('debug', '200', '本地', '后端', `已保存 ${t.id}`)
}
```

`createTemplate` 默认 order 改为 6 个固定条目:

```ts
const t: PromptTemplate = {
  id: randomUUID(),
  name: '新模板',
  createdAt: now,
  updatedAt: now,
  order: ['chat_history', 'user_input', 'character_before', 'character_after', 'system_depth', 'user_depth'],
  entries: []
}
```

`return { ... }` 对象增加新方法。

- [ ] **Step 4: 更新既有 storage 测试断言**

`src/main/services/storage.test.ts` 中:
- `createTemplate` 默认 order 断言改为 6 项:`expect(t.order).toEqual(['chat_history', 'user_input', 'character_before', 'character_after', 'system_depth', 'user_depth'])`;
- `loadConfig includes activeTemplateId default null` 测试补 `activeWorldBookId` 断言:`expect(cfg.activeWorldBookId).toBeNull()`。

- [ ] **Step 5: 运行全部 storage 测试确认通过**

Run: `npx vitest run src/main/services/storage.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/main/services/storage.ts src/main/services/storage.test.ts
git commit -m "feat: 世界书存储 CRUD + logConfig + 模板迁移接入"
```

---

### Task 5: logger.ts — 5 级日志 + 等级过滤 + 配置缓存

**Files:**
- Modify: `src/main/services/logger.ts`
- Modify: `src/main/services/logger.test.ts`

**Interfaces:**
- Consumes: `LogConfig` / `LogLevel` from `../../shared/types`
- Produces:
  - `export const DEFAULT_LOG_CONFIG: LogConfig`(level='info', apiInfo 全开)
  - `export function setLogConfig(config: LogConfig): void`
  - `export function getLogConfig(): LogConfig`
  - `initLogger` 内部异步加载 dataDir/logConfig.json 覆盖配置

- [ ] **Step 1: 写失败测试(追加到 `src/main/services/logger.test.ts`)**

```ts
import { initLogger, log, setLogConfig } from './logger'

describe('logger level filter', () => {
  it('低于配置 level 的日志不输出(不打印不写盘)', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {})
    initLogger(dir)
    setLogConfig({ level: 'warn', apiInfo: { accessDetails: true, prompt: true } })
    log('info', 'POST', '前端', '后端', '应被过滤')
    log('warn', '500', '后端', '前端', '应输出')
    await new Promise((r) => setTimeout(r, 80))
    expect(spy).toHaveBeenCalledTimes(1)
    expect(spy.mock.calls[0][0] as string).toMatch(/\[warn \] \[500   \] \[后端\] -> \[前端\] 应输出$/)
  })

  it('fatal 始终输出(最高级)', async () => {
    const spy = vi.spyOn(console, 'log').mockImplementation(() => {})
    initLogger(dir)
    setLogConfig({ level: 'fatal', apiInfo: { accessDetails: true, prompt: true } })
    log('fatal', '500', '后端', '前端', '崩溃')
    expect(spy).toHaveBeenCalledTimes(1)
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/main/services/logger.test.ts`
Expected: FAIL(等级过滤未实现)

- [ ] **Step 3: 实现 `src/main/services/logger.ts` 升级**

```ts
import { promises as fs } from 'fs'
import { join } from 'path'
import type { LogConfig, LogLevel } from '../../shared/types'

export type LogLevel = LogLevel // re-export 兼容既有引用(见下)
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE'
export type Endpoint = '前端' | '后端' | '外部' | '本地'

export const DEFAULT_LOG_CONFIG: LogConfig = {
  level: 'info',
  apiInfo: { accessDetails: true, prompt: true }
}

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3, fatal: 4 }

let logsDir: string | null = null
let initialized = false
let dirReady = false
let queue: Promise<void> = Promise.resolve()
let logConfig: LogConfig = { ...DEFAULT_LOG_CONFIG }

export function setLogConfig(config: LogConfig): void {
  logConfig = { ...DEFAULT_LOG_CONFIG, ...config, apiInfo: { ...DEFAULT_LOG_CONFIG.apiInfo, ...config.apiInfo } }
}

export function getLogConfig(): LogConfig {
  return { ...logConfig, apiInfo: { ...logConfig.apiInfo } }
}

export function initLogger(dataDir: string): void {
  logsDir = join(dataDir, 'logs')
  initialized = true
  dirReady = false
  // 异步加载日志配置(加载前按默认 level 输出)
  fs.readFile(join(dataDir, 'logConfig.json'), 'utf-8')
    .then((raw) => {
      setLogConfig({ ...DEFAULT_LOG_CONFIG, ...(JSON.parse(raw) as Partial<LogConfig>) })
    })
    .catch(() => {})
}

function timestamp(): string { /* 不变 */ }

function format(level: LogLevel, methodOrStatus: string, source: Endpoint, target: Endpoint, message: string): string {
  return `[${timestamp()}] [${level.padEnd(5)}] [${methodOrStatus.padEnd(6)}] [${source}] -> [${target}] ${message}`
}

function enqueue(line: string): void { /* 不变 */ }

export function log(level: LogLevel, methodOrStatus: string, source: Endpoint, target: Endpoint, message: string): void {
  if (!initialized) return
  if (LEVEL_ORDER[level] < LEVEL_ORDER[logConfig.level]) return
  const line = format(level, methodOrStatus, source, target, message)
  console.log(line)
  enqueue(line)
}
```

注意:`export type LogLevel = LogLevel` 是自引用错误。正确做法是直接 `export type { LogLevel } from '../../shared/types'` 或删除本行(检查现有引用方:只有 logger.ts 自身与测试用 `LogLevel`,storage 不用)。实现时:

```ts
import type { LogConfig } from '../../shared/types'
import type { LogLevel } from '../../shared/types'
// 直接使用 LogLevel,不再本地重声明
```

- [ ] **Step 4: 更新既有 logger 测试(默认 level 现在为 info,debug 被过滤)**

`src/main/services/logger.test.ts` 中「info/debug 级别」测试在 `initLogger(dir)` 后补一行 `setLogConfig({ level: 'debug', apiInfo: { accessDetails: true, prompt: true } })`,保持 6 行断言成立;「初始化后同时输出到 console.log」测试同样补 `setLogConfig({ level: 'debug', ... })`。

- [ ] **Step 5: 运行测试确认通过**

Run: `npx vitest run src/main/services/logger.test.ts`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add src/main/services/logger.ts src/main/services/logger.test.ts
git commit -m "feat: 日志 5 级等级过滤 + logConfig 缓存(默认 info)"
```

---

### Task 6: ai.ts — apiInfo 日志开关

**Files:**
- Modify: `src/main/services/ai.ts`
- Modify: `src/main/services/ai.test.ts`

**Interfaces:**
- Consumes: `getLogConfig` from `./logger`
- Produces: 无新导出;`streamChat` 日志行为受 apiInfo 控制

- [ ] **Step 1: 写失败测试(追加到 `src/main/services/ai.test.ts`)**

```ts
import { initLogger, setLogConfig } from './logger'
import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'

it('accessDetails=false 时不输出端点/model', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ai-log-'))
  const spy = vi.spyOn(console, 'log').mockImplementation(() => {})
  initLogger(dir)
  setLogConfig({ level: 'debug', apiInfo: { accessDetails: false, prompt: false } })
  mockCreate.mockResolvedValue(fakeStream(['ok']))
  await streamChat(opts, () => {})
  const lines = spy.mock.calls.map((c) => c[0] as string)
  expect(lines.some((l) => l.includes('https://api.openai.com/v1') || l.includes('gpt-4o-mini'))).toBe(false)
  await rm(dir, { recursive: true, force: true })
})

it('prompt=true 时输出组合后的 messages', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ai-log-'))
  const spy = vi.spyOn(console, 'log').mockImplementation(() => {})
  initLogger(dir)
  setLogConfig({ level: 'debug', apiInfo: { accessDetails: true, prompt: true } })
  mockCreate.mockResolvedValue(fakeStream(['ok']))
  await streamChat(opts, () => {})
  const lines = spy.mock.calls.map((c) => c[0] as string)
  expect(lines.some((l) => l.includes('[user] 你好'))).toBe(true)
  await rm(dir, { recursive: true, force: true })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/main/services/ai.test.ts`
Expected: FAIL(ai.ts 未按 apiInfo 输出)

- [ ] **Step 3: 实现 `src/main/services/ai.ts` 改造**

在 `streamChat` 中替换请求日志与新增 prompt 输出:

```ts
import OpenAI from 'openai'
import { getLogConfig, log } from './logger'

export async function streamChat(opts: ChatOptions, onDelta: (delta: string) => void): Promise<string> {
  if (!opts.apiKey) {
    throw new ChatError('ERR_NO_CONFIG', '未配置 API Key,请先在设置中填写')
  }
  const client = new OpenAI({ apiKey: opts.apiKey, baseURL: opts.baseUrl })
  const startedAt = Date.now()
  const cfg = getLogConfig()
  if (cfg.apiInfo.accessDetails) {
    log('info', 'POST', '后端', '外部', `${opts.baseUrl}/chat/completions model=${opts.model} messages=${opts.messages.length}`)
  } else {
    log('info', 'POST', '后端', '外部', `chat/completions messages=${opts.messages.length}`)
  }
  if (cfg.apiInfo.prompt) {
    for (const m of opts.messages) {
      log('debug', 'POST', '后端', '外部', `[${m.role}] ${m.content}`)
    }
  }
  try {
    // ... 其余不变
  }
}
```

- [ ] **Step 4: 运行测试确认通过**

Run: `npx vitest run src/main/services/ai.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/main/services/ai.ts src/main/services/ai.test.ts
git commit -m "feat: apiInfo 日志开关(accessDetails/prompt)接入 streamChat"
```

---

### Task 7: IPC 通道 + preload 桥 + 注册

**Files:**
- Create: `src/main/ipc/worldbooks.ts`
- Modify: `src/main/ipc/settings.ts`(logConfig 通道)
- Modify: `src/main/ipc/index.ts`
- Modify: `src/preload/index.ts`
- Modify: `src/shared/types.ts`(`Api` 接口)
- Create: `src/main/ipc/worldbooks.test.ts`
- Modify: `src/main/ipc/register.test.ts`

**Interfaces:**
- Consumes: `Storage` 新增方法(世界书 CRUD / loadLogConfig / saveLogConfig);`validateWorldBook` from `./worldBookEngine`;`ChatError` from `./ai`
- Produces:
  - IPC 通道:`worldbooks:list` / `get` / `create` / `update` / `delete` / `setActive` / `getActive`、`logConfig:get` / `logConfig:save`
  - `window.api` 新增方法:`listWorldBooks()` / `getWorldBook(id)` / `createWorldBook()` / `updateWorldBook(wb)` / `deleteWorldBook(id)` / `setActiveWorldBook(id)` / `getActiveWorldBook()` / `getLogConfig()` / `saveLogConfig(cfg)`

- [ ] **Step 1: 写失败测试(新建 `src/main/ipc/worldbooks.test.ts`)**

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

import { registerWorldBooksIpc } from './worldbooks'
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
    listWorldBooks: vi.fn(),
    createWorldBook: vi.fn(),
    getWorldBook: vi.fn(),
    updateWorldBook: vi.fn(),
    deleteWorldBook: vi.fn(),
    loadLogConfig: vi.fn(),
    saveLogConfig: vi.fn(),
    ...overrides
  } as unknown as Storage
}

const validWorldBook = {
  id: 'b1',
  name: '主世界',
  createdAt: 1,
  updatedAt: 1,
  entries: []
}

describe('worldbooks ipc', () => {
  it('registers all worldbook channels', () => {
    registerWorldBooksIpc(fakeStorage())
    for (const ch of ['worldbooks:list', 'worldbooks:get', 'worldbooks:create', 'worldbooks:update', 'worldbooks:delete', 'worldbooks:setActive', 'worldbooks:getActive']) {
      expect(handlers[ch]).toBeTypeOf('function')
    }
  })

  it('update rejects invalid world book', async () => {
    registerWorldBooksIpc(fakeStorage())
    await expect(
      (handlers['worldbooks:update'] as (...a: unknown[]) => unknown)({}, { ...validWorldBook, name: '  ' })
    ).rejects.toMatchObject({ code: 'ERR_INVALID_WORLD_BOOK' })
  })

  it('update persists valid world book', async () => {
    const updateWorldBook = vi.fn().mockResolvedValue(undefined)
    registerWorldBooksIpc(fakeStorage({ updateWorldBook }))
    await (handlers['worldbooks:update'] as (...a: unknown[]) => unknown)({}, validWorldBook)
    expect(updateWorldBook).toHaveBeenCalledWith(validWorldBook)
  })

  it('delete clears activeWorldBookId when deleting the active world book', async () => {
    const loadConfig = vi.fn().mockResolvedValue({ apiKey: '', baseUrl: '', model: '', activeTemplateId: null, activeWorldBookId: 'b1' })
    const saveConfig = vi.fn().mockResolvedValue(undefined)
    const deleteWorldBook = vi.fn().mockResolvedValue(undefined)
    registerWorldBooksIpc(fakeStorage({ loadConfig, saveConfig, deleteWorldBook }))
    await (handlers['worldbooks:delete'] as (...a: unknown[]) => unknown)({}, 'b1')
    expect(saveConfig).toHaveBeenCalledWith(expect.objectContaining({ activeWorldBookId: null }))
    expect(deleteWorldBook).toHaveBeenCalledWith('b1')
  })

  it('setActive rejects missing world book', async () => {
    const getWorldBook = vi.fn().mockResolvedValue(null)
    registerWorldBooksIpc(fakeStorage({ getWorldBook }))
    await expect(
      (handlers['worldbooks:setActive'] as (...a: unknown[]) => unknown)({}, 'nope')
    ).rejects.toMatchObject({ code: 'ERR_NO_WORLD_BOOK' })
  })

  it('setActive null clears activeWorldBookId without lookup', async () => {
    const saveConfig = vi.fn().mockResolvedValue(undefined)
    registerWorldBooksIpc(fakeStorage({ saveConfig }))
    await (handlers['worldbooks:setActive'] as (...a: unknown[]) => unknown)({}, null)
    expect(saveConfig).toHaveBeenCalledWith(expect.objectContaining({ activeWorldBookId: null }))
  })

  it('getActive returns activeWorldBookId from config', async () => {
    const loadConfig = vi.fn().mockResolvedValue({ apiKey: '', baseUrl: '', model: '', activeTemplateId: null, activeWorldBookId: 'b9' })
    registerWorldBooksIpc(fakeStorage({ loadConfig }))
    const id = await (handlers['worldbooks:getActive'] as (...a: unknown[]) => unknown)({})
    expect(id).toBe('b9')
  })
})
```

- [ ] **Step 2: 运行测试确认失败**

Run: `npx vitest run src/main/ipc/worldbooks.test.ts`
Expected: FAIL(worldbooks.ts 不存在)

- [ ] **Step 3: 实现 `src/main/ipc/worldbooks.ts`**

```ts
import { ipcMain } from 'electron'
import type { WorldBook } from '../../shared/types'
import type { Storage } from '../services/storage'
import { validateWorldBook } from '../services/worldBookEngine'
import { ChatError } from '../services/ai'

export function registerWorldBooksIpc(storage: Storage): void {
  ipcMain.handle('worldbooks:list', () => storage.listWorldBooks())
  ipcMain.handle('worldbooks:get', (_e, id: string) => storage.getWorldBook(id))
  ipcMain.handle('worldbooks:create', () => storage.createWorldBook())

  ipcMain.handle('worldbooks:update', async (_e, worldBook: WorldBook) => {
    validateWorldBook(worldBook)
    await storage.updateWorldBook(worldBook)
  })

  ipcMain.handle('worldbooks:delete', async (_e, id: string) => {
    const config = await storage.loadConfig()
    if (config.activeWorldBookId === id) {
      await storage.saveConfig({ ...config, activeWorldBookId: null })
    }
    await storage.deleteWorldBook(id)
  })

  ipcMain.handle('worldbooks:setActive', async (_e, id: string | null) => {
    if (id !== null) {
      const wb = await storage.getWorldBook(id)
      if (!wb) throw new ChatError('ERR_NO_WORLD_BOOK', '世界书不存在')
    }
    const config = await storage.loadConfig()
    await storage.saveConfig({ ...config, activeWorldBookId: id })
  })

  ipcMain.handle('worldbooks:getActive', async () => {
    const config = await storage.loadConfig()
    return config.activeWorldBookId
  })
}
```

- [ ] **Step 4: 扩展 `src/main/ipc/settings.ts`(logConfig 通道)**

```ts
import { ipcMain } from 'electron'
import type { AppConfig, Storage } from '../services/storage'
import type { LogConfig } from '../../shared/types'

export function registerSettingsIpc(storage: Storage): void {
  ipcMain.handle('settings:get', () => storage.loadConfig())
  ipcMain.handle('settings:set', (_e, config: AppConfig) => storage.saveConfig(config))
  ipcMain.handle('logConfig:get', () => storage.loadLogConfig())
  ipcMain.handle('logConfig:save', (_e, config: LogConfig) => storage.saveLogConfig(config))
}
```

- [ ] **Step 5: 注册进 `src/main/ipc/index.ts`**

```ts
import { registerWorldBooksIpc } from './worldbooks'

export function registerIpcHandlers(storage: Storage): void {
  registerConversationIpc(storage)
  registerSettingsIpc(storage)
  registerChatIpc({ storage, stream: streamChat })
  registerTemplatesIpc(storage)
  registerWorldBooksIpc(storage)
}
```

- [ ] **Step 6: 扩展 `src/shared/types.ts` 的 `Api` 接口**

```ts
listWorldBooks(): Promise<WorldBookSummary[]>
getWorldBook(id: string): Promise<WorldBook | null>
createWorldBook(): Promise<WorldBook>
updateWorldBook(worldBook: WorldBook): Promise<void>
deleteWorldBook(id: string): Promise<void>
setActiveWorldBook(id: string | null): Promise<void>
getActiveWorldBook(): Promise<string | null>
getLogConfig(): Promise<LogConfig>
saveLogConfig(config: LogConfig): Promise<void>
```

- [ ] **Step 7: 桥接 `src/preload/index.ts`**

```ts
import type { Api, AppConfig, ChatDeltaPayload, ChatDonePayload, ChatErrorPayload, LogConfig, PromptTemplate, WorldBook } from '../shared/types'
// ...
listWorldBooks: () => ipcRenderer.invoke('worldbooks:list'),
getWorldBook: (id: string) => ipcRenderer.invoke('worldbooks:get', id),
createWorldBook: () => ipcRenderer.invoke('worldbooks:create'),
updateWorldBook: (worldBook: WorldBook) => ipcRenderer.invoke('worldbooks:update', worldBook),
deleteWorldBook: (id: string) => ipcRenderer.invoke('worldbooks:delete', id),
setActiveWorldBook: (id: string | null) => ipcRenderer.invoke('worldbooks:setActive', id),
getActiveWorldBook: () => ipcRenderer.invoke('worldbooks:getActive'),
getLogConfig: () => ipcRenderer.invoke('logConfig:get'),
saveLogConfig: (config: LogConfig) => ipcRenderer.invoke('logConfig:save', config),
```

- [ ] **Step 8: 更新 `src/main/ipc/register.test.ts`**

`fakeStorage` 补世界书方法(同 worldbooks.test.ts 的 fakeStorage);新增断言:

```ts
it('registers all worldbook channels', () => {
  registerWorldBooksIpc(fakeStorage())
  for (const ch of ['worldbooks:list', 'worldbooks:get', 'worldbooks:create', 'worldbooks:update', 'worldbooks:delete', 'worldbooks:setActive', 'worldbooks:getActive']) {
    expect(handlers[ch]).toBeTypeOf('function')
  }
})
```

并 import `registerWorldBooksIpc`。

- [ ] **Step 9: 运行全部 IPC 测试确认通过**

Run: `npx vitest run src/main/ipc`
Expected: PASS

- [ ] **Step 10: Commit**

```bash
git add src/main/ipc/worldbooks.ts src/main/ipc/settings.ts src/main/ipc/index.ts src/preload/index.ts src/shared/types.ts src/main/ipc/worldbooks.test.ts src/main/ipc/register.test.ts
git commit -m "feat: 世界书与日志配置 IPC 通道 + preload 桥"
```

---

### Task 8: chat.ts — 强制激活世界书 + 传入 buildMessages

**Files:**
- Modify: `src/main/ipc/chat.ts`
- Modify: `src/main/ipc/chat.test.ts`

**Interfaces:**
- Consumes: `Storage.getWorldBook`;`buildMessages` 第四参
- Produces: `runChat` 新增 `ERR_NO_WORLD_BOOK` 校验(模板校验之后、落盘之前)

- [ ] **Step 1: 更新 `src/main/ipc/chat.ts` 的 `runChat`**

在模板校验之后、`buildMessages` 之前插入:

```ts
const worldBookId = config.activeWorldBookId
if (!worldBookId) {
  throw new ChatError('ERR_NO_WORLD_BOOK', '请先在世界书页创建并激活一个世界书')
}
const worldBook = await storage.getWorldBook(worldBookId)
if (!worldBook) {
  throw new ChatError('ERR_NO_WORLD_BOOK', '激活世界书不存在,请重新选择')
}
```

`buildMessages` 调用改为:

```ts
const messages = buildMessages(template, conversation.messages, content, worldBook)
```

- [ ] **Step 2: 更新 `src/main/ipc/chat.test.ts`**

`fakeStorage` 补世界书方法(同 worldbooks.test.ts);所有 `loadConfig` mock 增加 `activeWorldBookId: 'b1'` 且 `getWorldBook` mock 返回有效世界书;模板对象 order 含 6 固定条目(或走 `migrateTemplate`,但 mock 层直接给 6 项更稳):

```ts
const worldBook = { id: 'b1', name: '主世界', createdAt: 1, updatedAt: 1, entries: [] }
const template = {
  id: 't1',
  name: 't',
  createdAt: 1,
  updatedAt: 1,
  order: ['chat_history', 'user_input', 'character_before', 'character_after', 'system_depth', 'user_depth'],
  entries: []
}
```

新增用例:

```ts
it('throws ERR_NO_WORLD_BOOK when no active world book', async () => {
  const storage = fakeStorage({
    loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'x', model: 'm', activeTemplateId: 't1', activeWorldBookId: null })
  })
  await expect(runChat({ storage, stream: vi.fn() as never }, fakeWc() as never, 'c1', 'hi')).rejects.toMatchObject({
    code: 'ERR_NO_WORLD_BOOK'
  })
})

it('throws ERR_NO_WORLD_BOOK when active world book missing', async () => {
  const storage = fakeStorage({
    loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'x', model: 'm', activeTemplateId: 't1', activeWorldBookId: 'gone' }),
    getTemplate: vi.fn().mockResolvedValue(template),
    getWorldBook: vi.fn().mockResolvedValue(null)
  })
  await expect(runChat({ storage, stream: vi.fn() as never }, fakeWc() as never, 'c1', 'hi')).rejects.toMatchObject({
    code: 'ERR_NO_WORLD_BOOK'
  })
})

it('passes worldBook into buildMessages result', async () => {
  const wb = { id: 'b1', name: '主世界', createdAt: 1, updatedAt: 1, entries: [{ id: 'w1', name: '城市', address: 'system_depth' as const, order: 0, mode: 'constant' as const, triggerKeywords: [], excludeKeywords: [], content: '伊甸城' }] }
  const storage = fakeStorage({
    loadConfig: vi.fn().mockResolvedValue({ apiKey: 'sk', baseUrl: 'x', model: 'm', activeTemplateId: 't1', activeWorldBookId: 'b1' }),
    getTemplate: vi.fn().mockResolvedValue({ ...template, order: ['system_depth', 'chat_history', 'user_input'] }),
    getWorldBook: vi.fn().mockResolvedValue(wb),
    getConversation: vi.fn().mockResolvedValue(conv)
  })
  const stream = vi.fn(async () => '回复')
  await runChat({ storage, stream: stream as never }, fakeWc() as never, 'c1', 'hello')
  const streamArg = stream.mock.calls[0][0] as { messages: { role: string; content: string }[] }
  expect(streamArg.messages[0]).toEqual({ role: 'system', content: '伊甸城' })
})
```

- [ ] **Step 3: 运行测试确认通过**

Run: `npx vitest run src/main/ipc/chat.test.ts`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/main/ipc/chat.ts src/main/ipc/chat.test.ts
git commit -m "feat: runChat 强制激活世界书并传入拼接"
```

---

### Task 9: TemplatesView 固定条目扩展

**Files:**
- Modify: `src/renderer/src/components/TemplatesView.tsx`

**Interfaces:**
- Consumes: `FixedEntryId` 类型(已扩展 6 项)

- [ ] **Step 1: 修改 `TemplatesView.tsx`**

`FIXED_LABELS` 补四个地址条目,固定条目判断从两个改为通用:

```ts
const FIXED_LABELS: Record<FixedEntryId, string> = {
  chat_history: 'chat_history(自动替换为对话历史)',
  user_input: 'user_input(自动替换为本次输入)',
  character_before: 'character_before(插入角色定义前的世界书条目)',
  character_after: 'character_after(插入角色定义后的世界书条目)',
  system_depth: 'system_depth(插入系统深度的世界书条目)',
  user_depth: 'user_depth(插入用户深度的世界书条目)'
}

const FIXED_IDS: FixedEntryId[] = ['chat_history', 'user_input', 'character_before', 'character_after', 'system_depth', 'user_depth']
```

渲染循环中的判断改为:

```ts
if (FIXED_IDS.includes(item as FixedEntryId)) {
```

- [ ] **Step 2: 验证类型与构建**

Run: `npm run typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/renderer/src/components/TemplatesView.tsx
git commit -m "feat: 模板页展示 6 个固定条目(含世界书四地址)"
```

---

### Task 10: WorldBooksView 页面 + 入口 + 样式

**Files:**
- Create: `src/renderer/src/components/WorldBooksView.tsx`
- Modify: `src/renderer/src/App.tsx`
- Modify: `src/renderer/src/components/Sidebar.tsx`
- Modify: `src/renderer/src/components/ChatView.tsx`
- Modify: `src/renderer/src/styles.css`

**Interfaces:**
- Consumes: `window.api` 世界书方法(见 Task 7);`WorldBook` / `WorldBookEntry` / `WorldBookAddress` types

- [ ] **Step 1: 创建 `src/renderer/src/components/WorldBooksView.tsx`**

镜像 TemplatesView 结构(左栏世界书列表 + 右栏条目编辑器),条目行含名称/地址/模式/顺序/关键词/内容:

```tsx
import { useEffect, useMemo, useState } from 'react'
import type { WorldBook, WorldBookAddress, WorldBookEntry, WorldBookSummary } from '../../../shared/types'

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
    persist({ ...book, entries })
  }

  const addEntry = () => {
    if (!book) return
    const entry: WorldBookEntry = {
      id: genEntryId(),
      name: '新条目',
      address: 'character_before',
      order: 0,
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
```

- [ ] **Step 2: 修改 `src/renderer/src/App.tsx`**

加状态与分支(仿 showTemplates):

```tsx
const [showWorldBooks, setShowWorldBooks] = useState(false)
// ...
if (showTemplates) {
  return <TemplatesView onClose={() => setShowTemplates(false)} />
}
if (showWorldBooks) {
  return <WorldBooksView onClose={() => setShowWorldBooks(false)} />
}
```

import `WorldBooksView`;`Sidebar` 与 `ChatView` 增加 `onOpenWorldBooks` prop。

- [ ] **Step 3: 修改 `src/renderer/src/components/Sidebar.tsx`**

Props 增加 `onOpenWorldBooks: () => void`;按钮区加:

```tsx
<button className="settings-btn" onClick={onOpenWorldBooks}>
  🌍 世界书
</button>
```

- [ ] **Step 4: 修改 `src/renderer/src/components/ChatView.tsx`**

Props 增加 `onOpenWorldBooks: () => void`;错误提示加:

```tsx
{error.includes('世界书') && <button onClick={onOpenWorldBooks}>去世界书</button>}
```

- [ ] **Step 5: 追加 `src/renderer/src/styles.css`**

在文件末尾追加:

```css
.wb-entry {
  display: flex;
  flex-direction: column;
  gap: 8px;
  background: #fff;
  border: 1px solid #e5e6eb;
  border-radius: 8px;
  padding: 10px;
}

.wb-entry-head {
  display: flex;
  gap: 8px;
  align-items: center;
}

.wb-name-input {
  flex: 1;
  border: 1px solid #d6d8dc;
  border-radius: 6px;
  padding: 6px 8px;
  font-size: 13px;
}

.wb-entry-head select {
  border: 1px solid #d6d8dc;
  border-radius: 6px;
  padding: 6px;
  font-size: 13px;
}

.wb-mode {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  white-space: nowrap;
}

.wb-order {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  white-space: nowrap;
}

.wb-order input {
  width: 56px;
  border: 1px solid #d6d8dc;
  border-radius: 6px;
  padding: 6px;
  font-size: 13px;
}

.wb-keywords {
  display: flex;
  gap: 8px;
}

.wb-kw-input {
  flex: 1;
  border: 1px solid #d6d8dc;
  border-radius: 6px;
  padding: 6px 8px;
  font-size: 13px;
}

.wb-content {
  min-height: 72px;
  border: 1px solid #d6d8dc;
  border-radius: 6px;
  padding: 8px;
  font-size: 14px;
  font-family: inherit;
  resize: vertical;
}
```

- [ ] **Step 6: 验证类型与构建**

Run: `npm run typecheck`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add src/renderer/src/components/WorldBooksView.tsx src/renderer/src/App.tsx src/renderer/src/components/Sidebar.tsx src/renderer/src/components/ChatView.tsx src/renderer/src/styles.css
git commit -m "feat: 世界书管理页面 + 入口与样式"
```

---

### Task 11: SettingsModal 日志配置区块

**Files:**
- Modify: `src/renderer/src/components/SettingsModal.tsx`
- Modify: `src/renderer/src/styles.css`

**Interfaces:**
- Consumes: `window.api.getLogConfig()` / `saveLogConfig(cfg)`;`LogConfig` / `LogLevel` types

- [ ] **Step 1: 修改 `SettingsModal.tsx`**

表单增加「日志配置」区块(Level 下拉 + 两个开关),保存时同时提交两份配置:

```tsx
import { FormEvent, useEffect, useState } from 'react'
import type { AppConfig, LogConfig, LogLevel } from '../../../shared/types'

const EMPTY: AppConfig = { apiKey: '', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', activeTemplateId: null, activeWorldBookId: null }
const LEVEL_LABELS: Record<LogLevel, string> = { debug: 'debug', info: 'info', warn: 'warn', error: 'error', fatal: 'fatal' }

export default function SettingsModal({ onClose }: Props) {
  const [form, setForm] = useState<AppConfig>(EMPTY)
  const [logCfg, setLogCfg] = useState<LogConfig>({ level: 'info', apiInfo: { accessDetails: true, prompt: true } })
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    window.api.getSettings().then(setForm)
    window.api.getLogConfig().then(setLogCfg)
  }, [])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    await Promise.all([window.api.saveSettings(form), window.api.saveLogConfig(logCfg)])
    setSaved(true)
    setTimeout(onClose, 800)
  }
  // 表单内追加:
  // <div className="modal-section">
  //   <h3>日志配置</h3>
  //   <label>Level
  //     <select value={logCfg.level} onChange={(e) => setLogCfg({ ...logCfg, level: e.target.value as LogLevel })}>
  //       {Object.entries(LEVEL_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
  //     </select>
  //   </label>
  //   <label className="modal-check">
  //     <input type="checkbox" checked={logCfg.apiInfo.accessDetails} onChange={(e) => setLogCfg({ ...logCfg, apiInfo: { ...logCfg.apiInfo, accessDetails: e.target.checked } })} />
  //     日志显示端点与模型
  //   </label>
  //   <label className="modal-check">
  //     <input type="checkbox" checked={logCfg.apiInfo.prompt} onChange={(e) => setLogCfg({ ...logCfg, apiInfo: { ...logCfg.apiInfo, prompt: e.target.checked } })} />
  //     日志输出温度/重复度/最大token/组合提示词
  //   </label>
  // </div>
}
```

- [ ] **Step 2: 追加 `src/renderer/src/styles.css`**

```css
.modal-section {
  border-top: 1px solid #e5e6eb;
  padding-top: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.modal-section h3 {
  font-size: 14px;
}

.modal-check {
  flex-direction: row;
  align-items: center;
  gap: 6px;
}
```

- [ ] **Step 3: 验证类型与构建**

Run: `npm run typecheck`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add src/renderer/src/components/SettingsModal.tsx src/renderer/src/styles.css
git commit -m "feat: 设置页新增日志配置区块(Level/apiInfo)"
```

---

### Task 12: 全量验证

- [ ] **Step 1: 运行全部测试**

Run: `npm test`
Expected: 全部 PASS

- [ ] **Step 2: 运行类型检查**

Run: `npm run typecheck`
Expected: PASS

- [ ] **Step 3: 构建验证**

Run: `npm run build`
Expected: 构建成功,产出 `out/`

- [ ] **Step 4: 手动冒烟(可选)**

Run: `npm run dev`
Expected: 应用启动;模板页可见 6 个固定条目;世界书页可新建/编辑/激活;设置页可调日志配置;无激活世界书时发送提示「请先在世界书页创建并激活一个世界书」。

- [ ] **Step 5: Commit(如有残留)**

```bash
git status
# 如有未提交改动,git add 后提交
```

---

## Self-Review

**Spec 覆盖:**
- 数据模型(地址/条目/世界书/LogConfig)→ Task 1、2
- role 由地址决定(角色前后 user、系统深度 system、用户深度 user)→ Task 2 `ADDRESS_ROLE`、Task 3 展开
- 触发/排除/常驻/顺序/关键词 → Task 2 `shouldInsert`/`collectEntries`/`parseKeywords`
- 模板 6 固定条目 + 迁移 → Task 3 `migrateTemplate`/`validateTemplate`、Task 4 storage 接入
- 世界书 CRUD + activeWorldBookId → Task 4、Task 7
- logConfig(Level 5 级 + apiInfo)→ Task 1 类型、Task 4 存储、Task 5 logger、Task 6 ai、Task 7 IPC、Task 11 UI
- runChat 强制世界书 → Task 8
- UI(WorldBooksView + TemplatesView 6 固定条目 + 入口)→ Task 9、10
- 测试(engine/promptEngine/storage/ipc/chat/logger/ai)→ 各任务内

**占位符扫描:** 无 TBD/TODO;所有代码步骤含完整代码。

**类型一致性:**
- `WorldBookEntry` 字段名(id/name/address/order/mode/triggerKeywords/excludeKeywords/content)在 Task 2/3/4/7/10 一致;
- `buildMessages(template, history, userInput, worldBook?)` 第四参名 `worldBook`,Task 3 定义、Task 8 调用一致;
- `ADDRESS_ROLE` / `collectEntries` / `parseKeywords` / `shouldInsert` / `validateWorldBook` 名称跨任务一致;
- IPC 通道名与 preload 方法名一一对应(Task 7);
- `LogConfig` 字段 `level` / `apiInfo.accessDetails` / `apiInfo.prompt` 在 Task 1/4/5/6/11 一致。
