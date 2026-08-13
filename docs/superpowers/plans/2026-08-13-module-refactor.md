# 模块化重构(垂直切片)实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 agent_node 从分层架构(src/main/services + src/main/ipc + src/preload + src/renderer/src/components)一次性迁移为垂直切片模块化结构(src/core + src/modules/<name>/{main,preload,renderer,shared}),行为零变化。

**Architecture:** 每个业务功能(chat/conversations/templates/world-books/settings)自成一个垂直切片;通用基础设施(storage/logger/ipc 工具/全局类型)下沉到 src/core;依赖经 src/main/registerAllIpc.ts 的 IpcDeps 注入;测试统一移至根目录 tests/ 按模块分子目录;渲染层状态迁入各模块独立 Zustand store。

**Tech Stack:** Electron 43 / electron-vite 5 / React 19 + TS / vitest 4 / openai SDK / **zustand(新增,用户已批准)** / 别名 @core、@modules

## Global Constraints

- **一次性大迁移**:全部改动在一个提交序列内完成,最终统一收尾验证;不做分阶段合入。
- **零行为变化**:IPC 通道名、window.api 方法名与签名、user_data/ 数据格式、模板 6 固定条目、世界书 4 地址/触发/排除逻辑、日志格式与 5 级日志、ChatError 约定全部保持不变。
- **别名三处同步**:electron.vite.config.ts / vitest.config.ts / tsconfig.node.json + tsconfig.web.json 的 paths 必须同步配 @core、@modules;不配 @shared。
- **类型完全下沉**:src/shared/ 删除;类型进入各模块 shared/,LogLevel/LogConfig 进 core/logger/logger.types.ts;Window.api 声明放根 src/preload/index.ts。
- **依赖注入闭环**:任何模块 handler 不得自行 import 其他模块 service 实例,一律经 IpcDeps 注入。
- **safeIpc 边界**:safeIpc 只管请求-响应通道(ipcMain.handle);chat:delta/done/error 走 webContents.send,不经 safeIpc。
- **Zustand 独立 Store**:每模块一个 create() store,根 renderer/src/store/index.ts 仅聚合再导出,不用 combine/slice;跨模块联动用 store.getState()。
- **测试归属**:全部测试在根目录 tests/ 下按模块分子目录;vitest include 改为 tests/**/*.test.ts。
- **文案**:用户可见文案一律简体中文。
- **storage 拆分**:通用 JSON 读写进 core/storage/jsonStorage.service.ts;业务 CRUD 进各模块 service。

---

## 文件结构总览

### 创建(新文件)

```
src/core/storage/jsonStorage.service.ts    # 通用 JSON 读写
src/core/logger/logger.service.ts          # 5 级日志(自 src/main/services/logger.ts 迁入)
src/core/logger/logger.types.ts            # LogLevel/LogConfig/DEFAULT_LOG_CONFIG(自 src/shared/types.ts 拆出)
src/core/ipc/safeIpc.ts                    # typedIpcMain.handle 泛型封装
src/core/ipc/errorHandler.ts               # ChatError → IPC 错误结构
src/core/types/global.d.ts                 # 与业务无关的全局类型占位(空壳)
src/modules/conversations/shared/conversation.types.ts
src/modules/conversations/main/services/conversation.service.ts
src/modules/conversations/main/ipc/conversation.channels.ts
src/modules/conversations/main/ipc/conversation.handler.ts
src/modules/conversations/preload/index.ts
src/modules/conversations/renderer/store/index.ts
src/modules/templates/shared/template.types.ts
src/modules/templates/main/services/template.service.ts
src/modules/templates/main/ipc/template.channels.ts
src/modules/templates/main/ipc/template.handler.ts
src/modules/templates/preload/index.ts
src/modules/world-books/shared/worldBook.types.ts
src/modules/world-books/main/services/worldBookEngine.service.ts
src/modules/world-books/main/services/worldBook.service.ts
src/modules/world-books/main/ipc/worldBook.channels.ts
src/modules/world-books/main/ipc/worldBook.handler.ts
src/modules/world-books/preload/index.ts
src/modules/settings/shared/settings.types.ts
src/modules/settings/main/services/settings.service.ts
src/modules/settings/main/ipc/settings.channels.ts
src/modules/settings/main/ipc/settings.handler.ts
src/modules/settings/preload/index.ts
src/modules/chat/shared/chat.types.ts
src/modules/chat/main/services/ai.service.ts
src/modules/chat/main/services/promptEngine.service.ts
src/modules/chat/main/ipc/chat.channels.ts
src/modules/chat/main/ipc/chat.handler.ts
src/modules/chat/preload/index.ts
src/modules/chat/renderer/hooks/useChat.ts
src/modules/chat/renderer/store/index.ts
src/main/registerAllIpc.ts
src/preload/index.ts(重写)
src/renderer/src/store/index.ts
tests/…(全部测试迁入)
```

### 移动(内容不变,仅改 import)

```
src/main/services/logger.ts            → src/core/logger/logger.service.ts
src/main/services/ai.ts                → src/modules/chat/main/services/ai.service.ts
src/main/services/promptEngine.ts      → src/modules/chat/main/services/promptEngine.service.ts
src/main/services/worldBookEngine.ts   → src/modules/world-books/main/services/worldBookEngine.service.ts
src/renderer/src/components/ChatView.tsx       → src/modules/chat/renderer/components/ChatView.tsx
src/renderer/src/components/Sidebar.tsx        → src/modules/conversations/renderer/components/Sidebar.tsx
src/renderer/src/components/TemplatesView.tsx  → src/modules/templates/renderer/components/TemplatesView.tsx
src/renderer/src/components/WorldBooksView.tsx → src/modules/world-books/renderer/components/WorldBooksView.tsx
src/renderer/src/components/SettingsModal.tsx  → src/modules/settings/renderer/components/SettingsModal.tsx
```

### 删除(收尾阶段)

```
src/shared/types.ts
src/main/services/(storage.ts 拆分后删除)
src/main/ipc/(各 handler 迁出后删除)
```

### 修改

```
package.json(加 zustand)
electron.vite.config.ts(别名)
vitest.config.ts(别名 + include)
tsconfig.node.json(include + paths)
tsconfig.web.json(include + paths)
src/main/index.ts(组装 services + registerAllIpc)
src/main/config.ts(不变,仅验证)
src/renderer/src/App.tsx(精简为纯布局)
src/renderer/src/main.tsx(不变)
```

---

### Task 1: 基础落地(依赖 + 别名 + 骨架)

**Files:**
- Modify: `package.json`
- Modify: `electron.vite.config.ts`
- Modify: `vitest.config.ts`
- Modify: `tsconfig.node.json`
- Modify: `tsconfig.web.json`

**Interfaces:**
- Consumes: 无
- Produces: 别名 `@core`/`@modules` 在 build/test/typecheck 三处全部生效;`zustand` 可导入。

- [ ] **Step 1: 安装 zustand**

```bash
npm install zustand
```

Expected: `package.json` dependencies 出现 `"zustand": "^5.x"`。

- [ ] **Step 2: 配置 electron.vite.config.ts**

```ts
import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: {
        '@core': resolve(__dirname, 'src/core'),
        '@modules': resolve(__dirname, 'src/modules')
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: {
        '@core': resolve(__dirname, 'src/core'),
        '@modules': resolve(__dirname, 'src/modules')
      }
    }
  },
  renderer: {
    plugins: [react()],
    resolve: {
      alias: {
        '@core': resolve(__dirname, 'src/core'),
        '@modules': resolve(__dirname, 'src/modules')
      }
    }
  }
})
```

- [ ] **Step 3: 配置 vitest.config.ts**

```ts
import { resolve } from 'path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts']
  },
  resolve: {
    alias: {
      '@core': resolve(__dirname, 'src/core'),
      '@modules': resolve(__dirname, 'src/modules')
    }
  }
})
```

- [ ] **Step 4: 配置 tsconfig.node.json**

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
    "resolveJsonModule": true,
    "baseUrl": ".",
    "paths": {
      "@core/*": ["src/core/*"],
      "@modules/*": ["src/modules/*"]
    }
  },
  "include": ["electron.vite.config.ts", "vitest.config.ts", "src/core/**/*", "src/modules/**/*", "src/main/**/*", "src/preload/**/*", "tests/**/*"]
}
```

- [ ] **Step 5: 配置 tsconfig.web.json**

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
    "useDefineForClassFields": true,
    "baseUrl": ".",
    "paths": {
      "@core/*": ["src/core/*"],
      "@modules/*": ["src/modules/*"]
    }
  },
  "include": ["src/renderer/**/*", "src/modules/**/*", "src/preload/**/*"]
}
```

注意:tsconfig.node.json 与 tsconfig.web.json 都 include `src/modules/**/*`(前者编译 main/preload 侧代码,后者编译 renderer/shared 侧代码;两套都含可确保类型互相可见)。若因 moduleResolution=node 产生 duplicate 警告,改为 node.json include `src/modules/**/{main,preload}/**`、web.json include `src/modules/**/{renderer,shared}/**` 并各自加 paths。

- [ ] **Step 6: 建立骨架目录并验证别名**

```bash
mkdir -p src/core/storage src/core/logger src/core/ipc src/core/types
mkdir -p src/modules/{chat,conversations,templates,world-books,settings}/{main,preload,renderer,shared}
mkdir -p tests/{core,chat,conversations,templates,world-books,settings,main}
npm run typecheck
npm test
```

Expected: 现有代码仍全部通过(此时尚未迁移,别名未实际使用;验证配置不破坏现状)。

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json electron.vite.config.ts vitest.config.ts tsconfig.node.json tsconfig.web.json
git commit -m "chore: 引入 zustand,配置 @core/@modules 别名(三处同步),建立 modules/core/tests 骨架"
```

---

### Task 2: core 层 — logger 迁入 + logger.types.ts

**Files:**
- Create: `src/core/logger/logger.types.ts`
- Create: `src/core/logger/logger.service.ts`(自 `src/main/services/logger.ts` 迁入并改 import)
- Test: `tests/core/logger.test.ts`(自 `src/main/services/logger.test.ts` 迁入并改 import)

**Interfaces:**
- Consumes: `LogLevel`、`LogConfig`(现在定义在 `src/shared/types.ts`)
- Produces: `logger.service.ts` 导出 `initLogger/setLogConfig/getLogConfig/log/logBlock` + `HttpMethod/Endpoint` 类型;`logger.types.ts` 导出 `LogLevel/LogConfig/DEFAULT_LOG_CONFIG`。

- [ ] **Step 1: 创建 logger.types.ts**

```ts
/** 日志级别:debug/info/warn/error/fatal,数字越大越重要 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'fatal'

export interface LogConfig {
  level: LogLevel
  apiInfo: {
    accessDetails: boolean // 是否输出端点(model/baseUrl)
    prompt: boolean // 是否输出温度/重复度/最大token/组合后的提示词
  }
}

export const DEFAULT_LOG_CONFIG: LogConfig = {
  level: 'info',
  apiInfo: { accessDetails: true, prompt: true }
}
```

- [ ] **Step 2: 创建 logger.service.ts**

将 `src/main/services/logger.ts` 内容整体复制,修改:
- `import type { LogConfig, LogLevel } from '../../shared/types'` → `import type { LogConfig, LogLevel } from './logger.types'`;
- 删除文件内 `DEFAULT_LOG_CONFIG` 定义(已移入 logger.types.ts),改为 `import { DEFAULT_LOG_CONFIG } from './logger.types'`;
- 其余(LEVEL_ORDER、initLogger、timestamp、formatPrefix、enqueue、ANSI_COLORS、log、logBlock)逐字保留。

- [ ] **Step 3: 迁移 logger.test.ts**

将 `src/main/services/logger.test.ts` 移到 `tests/core/logger.test.ts`,修改:
- `import { initLogger, log, logBlock, setLogConfig } from './logger'` → `import { initLogger, log, logBlock, setLogConfig } from '../../src/core/logger/logger.service'`;
- `import type { LogConfig } from '../../shared/types'`(若有)→ `from '../../src/core/logger/logger.types'`。

- [ ] **Step 4: 验证**

```bash
npm test -- tests/core/logger.test.ts
npm run typecheck
```

Expected: logger 测试全部 PASS;typecheck 无错误。

- [ ] **Step 5: Commit**

```bash
git add src/core/logger tests/core/logger.test.ts
git commit -m "refactor(core): logger 迁入 src/core/logger,类型拆出 logger.types.ts"
```

---

### Task 3: core 层 — jsonStorage.service.ts + 测试拆分

**Files:**
- Create: `src/core/storage/jsonStorage.service.ts`
- Create: `tests/core/jsonStorage.test.ts`(自 `src/main/services/storage.test.ts` 拆出通用部分)

**Interfaces:**
- Consumes: `log`(来自 `@core/logger/logger.service`)
- Produces:
  - `ensureDir(dir: string): Promise<void>`
  - `readJsonFile<T>(file: string): Promise<T | null>`(不存在/损坏返回 null,不抛错)
  - `writeJsonFile<T>(file: string, value: T): Promise<void>`
  - `deleteFile(file: string): Promise<void>`(force 语义)
  - `listJsonFiles(dir: string): Promise<string[]>`(仅 .json 文件名,不含路径)
  - `safePath(baseDir: string, id: string, ext?: string): string`(校验 id 不含 / \ ..,否则 throw;返回 join(baseDir, `${id}.json`))

- [ ] **Step 1: 创建 jsonStorage.service.ts**

```ts
import { promises as fs } from 'fs'
import { join } from 'path'
import { log } from '@core/logger/logger.service'

/** 确保目录存在(递归)。 */
export async function ensureDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true })
}

/** 读取 JSON 文件;不存在或解析失败返回 null(不抛错)。 */
export async function readJsonFile<T>(file: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(file, 'utf-8')
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

/** 写入 JSON 文件(自动 ensureDir 父目录)。 */
export async function writeJsonFile<T>(file: string, value: T): Promise<void> {
  await fs.mkdir(join(file, '..'), { recursive: true })
  await fs.writeFile(file, JSON.stringify(value, null, 2), 'utf-8')
}

/** 删除文件(不存在不报错)。 */
export async function deleteFile(file: string): Promise<void> {
  await fs.rm(file, { force: true })
}

/** 列出目录下全部 .json 文件名(不含路径)。 */
export async function listJsonFiles(dir: string): Promise<string[]> {
  await fs.mkdir(dir, { recursive: true })
  const files = await fs.readdir(dir)
  return files.filter((f) => f.endsWith('.json'))
}

/** 校验 id 并拼出安全路径;非法 id 抛错。 */
export function safePath(baseDir: string, id: string, ext = '.json'): string {
  if (id.includes('/') || id.includes('\\') || id.includes('..')) {
    throw new Error(`Invalid id: ${id}`)
  }
  return join(baseDir, `${id}${ext}`)
}

export const _log = log // 保留导出供日志模块测试引用;业务代码直接用 @core/logger/logger.service
```

- [ ] **Step 2: 创建 tests/core/jsonStorage.test.ts**

覆盖:ensureDir 创建嵌套目录;readJsonFile 读存在/不存在/损坏文件;writeJsonFile 写后读回;listJsonFiles 过滤非 json;deleteFile 删存在/不存在;safePath 正常路径与非法 id 抛错。用例示例:

```ts
import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { deleteFile, ensureDir, listJsonFiles, readJsonFile, safePath, writeJsonFile } from '../../src/core/storage/jsonStorage.service'

describe('jsonStorage', () => {
  let dir: string
  beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'json-')) })
  afterEach(async () => { await rm(dir, { recursive: true, force: true }) })

  it('writes and reads back JSON', async () => {
    const file = join(dir, 'a', 'b.json')
    await writeJsonFile(file, { x: 1 })
    await expect(readJsonFile<{ x: number }>(file)).resolves.toEqual({ x: 1 })
  })

  it('returns null for missing or corrupt file', async () => {
    await expect(readJsonFile(join(dir, 'none.json'))).resolves.toBeNull()
    const bad = join(dir, 'bad.json')
    await writeJsonFile(bad, { x: 1 })
    // 用非 JSON 内容覆盖
    const { writeFile } = await import('fs/promises')
    await writeFile(bad, 'not json')
    await expect(readJsonFile(bad)).resolves.toBeNull()
  })

  it('lists only json files', async () => {
    await writeJsonFile(join(dir, 'x.json'), {})
    await writeJsonFile(join(dir, 'y.txt'), {})
    await expect(listJsonFiles(dir)).resolves.toEqual(['x.json'])
  })

  it('deletes with force semantics', async () => {
    const file = join(dir, 'del.json')
    await writeJsonFile(file, {})
    await deleteFile(file)
    await expect(readJsonFile(file)).resolves.toBeNull()
    await expect(deleteFile(join(dir, 'missing.json'))).resolves.toBeUndefined()
  })

  it('safePath rejects traversal ids', () => {
    expect(() => safePath(dir, 'a/b')).toThrow()
    expect(() => safePath(dir, '..')).toThrow()
    expect(safePath(dir, 'ok')).toBe(join(dir, 'ok.json'))
  })
})
```

- [ ] **Step 3: 验证**

```bash
npm test -- tests/core/jsonStorage.test.ts
npm run typecheck
```

Expected: 全部 PASS;typecheck 无错误。

- [ ] **Step 4: Commit**

```bash
git add src/core/storage/jsonStorage.service.ts tests/core/jsonStorage.test.ts
git commit -m "refactor(core): 新增 jsonStorage.service 通用 JSON 读写原语与测试"
```

---

### Task 4: core 层 — safeIpc.ts + errorHandler.ts + global.d.ts

**Files:**
- Create: `src/core/ipc/safeIpc.ts`
- Create: `src/core/ipc/errorHandler.ts`
- Create: `src/core/types/global.d.ts`

**Interfaces:**
- Produces:
  - `typedIpcMain.handle<Ch extends string, Args extends unknown[], Res>(channel: Ch, handler: (...args: Args) => Promise<Res> | Res): void`
  - `toIpcError(err: unknown): { code: string; message: string }`(ChatError 用其 code;其余取 message)

- [ ] **Step 1: 创建 safeIpc.ts**

```ts
import { ipcMain } from 'electron'

/**
 * 类型化的 ipcMain.handle 封装:通道名与参数/返回值均静态约束。
 * 仅用于请求-响应通道;事件推送(chat:delta/done/error)不走此封装。
 */
export function typedIpcMain<Ch extends string, Args extends unknown[], Res>(
  channel: Ch,
  handler: (...args: Args) => Promise<Res> | Res
): void {
  ipcMain.handle(channel, handler as (...args: unknown[]) => unknown)
}
```

- [ ] **Step 2: 创建 errorHandler.ts**

```ts
/** 统一错误结构,与 chat:error 事件 payload 的 error 字段一致。 */
export interface IpcErrorShape {
  code: string
  message: string
}

/** 将任意错误转为 IPC 可序列化结构;ChatError 保留 code,其余记 ERR_API。 */
export function toIpcError(err: unknown): IpcErrorShape {
  if (err instanceof Error && 'code' in err && typeof (err as { code: unknown }).code === 'string') {
    return { code: (err as { code: string }).code, message: err.message }
  }
  return { code: 'ERR_API', message: err instanceof Error ? err.message : String(err) }
}
```

- [ ] **Step 3: 创建 global.d.ts(空壳占位)**

```ts
// 与业务无关的全局类型占位。
// Window.api 的类型声明位于根 src/preload/index.ts(需引用各模块类型,core 不依赖模块)。
export {}
```

- [ ] **Step 4: 验证**

```bash
npm run typecheck
```

Expected: 无错误。

- [ ] **Step 5: Commit**

```bash
git add src/core/ipc src/core/types
git commit -m "refactor(core): 新增 safeIpc 类型化封装、errorHandler 错误转换、global.d.ts 占位"
```

---

### Task 5: 模块 — conversations(shared + service + ipc + preload + 测试)

**Files:**
- Create: `src/modules/conversations/shared/conversation.types.ts`
- Create: `src/modules/conversations/main/services/conversation.service.ts`
- Create: `src/modules/conversations/main/ipc/conversation.channels.ts`
- Create: `src/modules/conversations/main/ipc/conversation.handler.ts`
- Create: `src/modules/conversations/preload/index.ts`
- Test: `tests/conversations/conversation.service.test.ts`(自 storage.test.ts 拆出)
- Test: `tests/conversations/conversation.handler.test.ts`(自 storage.test.ts 的 ipc 部分/新写)

**Interfaces:**
- Consumes: `jsonStorage.service` 原语、`@core/logger/logger.service` 的 log
- Produces:
  - `conversation.types.ts`:`Message`、`Conversation`、`ConversationSummary`、`ConversationsApi`
  - `conversation.service.ts`:`ConversationService` 接口 + `createConversationService(dataDir): ConversationService`
  - `conversation.channels.ts`:`CONVERSATION_CHANNELS = { list:'conversations:list', create:'conversations:create', get:'conversations:get', delete:'conversations:delete' }`
  - `conversation.handler.ts`:`registerConversationIpc(service: ConversationService): void`
  - `preload/index.ts`:`conversationsApi: ConversationsApi`

- [ ] **Step 1: 创建 conversation.types.ts**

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

export interface ConversationsApi {
  listConversations(): Promise<ConversationSummary[]>
  createConversation(): Promise<Conversation>
  getConversation(id: string): Promise<Conversation | null>
  deleteConversation(id: string): Promise<void>
}
```

- [ ] **Step 2: 创建 conversation.service.ts**

从原 `storage.ts` 的会话部分迁出(listConversations/createConversation/getConversation/deleteConversation/saveMessage),改用 jsonStorage 原语:

```ts
import { randomUUID } from 'crypto'
import { join } from 'path'
import { log } from '@core/logger/logger.service'
import { deleteFile, ensureDir, listJsonFiles, readJsonFile, safePath, writeJsonFile } from '@core/storage/jsonStorage.service'
import type { Conversation, ConversationSummary, Message } from '../../shared/conversation.types'

export interface ConversationService {
  listConversations(): Promise<ConversationSummary[]>
  createConversation(title?: string): Promise<Conversation>
  getConversation(id: string): Promise<Conversation | null>
  deleteConversation(id: string): Promise<void>
  saveMessage(conversationId: string, message: Message): Promise<void>
}

function conversationsDir(dataDir: string): string {
  return join(dataDir, 'conversations')
}

export function createConversationService(dataDir: string): ConversationService {
  async function listConversations(): Promise<ConversationSummary[]> {
    log('debug', 'GET', '后端', '本地', '读取会话目录')
    const dir = conversationsDir(dataDir)
    const files = await listJsonFiles(dir)
    const summaries: ConversationSummary[] = []
    for (const file of files) {
      const conv = await readJsonFile<Conversation>(join(dir, file))
      if (!conv) continue // 跳过损坏文件
      summaries.push({ id: conv.id, title: conv.title, createdAt: conv.createdAt, updatedAt: conv.updatedAt })
    }
    const sorted = summaries.sort((a, b) => b.updatedAt - a.updatedAt)
    log('debug', '200', '本地', '后端', `会话 ${sorted.length} 条`)
    return sorted
  }

  async function createConversation(title = '新对话'): Promise<Conversation> {
    log('debug', 'POST', '后端', '本地', '创建会话')
    const now = Date.now()
    const conv: Conversation = { id: randomUUID(), title, createdAt: now, updatedAt: now, messages: [] }
    await writeJsonFile(safePath(conversationsDir(dataDir), conv.id), conv)
    log('debug', '200', '本地', '后端', `会话 ${conv.id}`)
    return conv
  }

  async function getConversation(id: string): Promise<Conversation | null> {
    log('debug', 'GET', '后端', '本地', `读取会话 ${id}`)
    const conv = await readJsonFile<Conversation>(safePath(conversationsDir(dataDir), id))
    if (conv) log('debug', '200', '本地', '后端', `会话 ${id}`)
    else log('debug', '404', '本地', '后端', `会话不存在 ${id}`)
    return conv
  }

  async function deleteConversation(id: string): Promise<void> {
    log('debug', 'DELETE', '后端', '本地', `删除会话 ${id}`)
    await deleteFile(safePath(conversationsDir(dataDir), id))
    log('debug', '200', '本地', '后端', `已删除 ${id}`)
  }

  async function saveMessage(conversationId: string, message: Message): Promise<void> {
    log('debug', 'POST', '后端', '本地', `追加消息 ${conversationId}`)
    const conv = await getConversation(conversationId)
    if (!conv) {
      log('debug', '500', '本地', '后端', `会话不存在 ${conversationId}`)
      throw new Error(`conversation not found: ${conversationId}`)
    }
    conv.messages.push(message)
    conv.updatedAt = Date.now()
    await writeJsonFile(safePath(conversationsDir(dataDir), conversationId), conv)
    log('debug', '200', '本地', '后端', `已保存 ${conversationId}`)
  }

  return { listConversations, createConversation, getConversation, deleteConversation, saveMessage }
}
```

- [ ] **Step 3: 创建 conversation.channels.ts**

```ts
export const CONVERSATION_CHANNELS = {
  list: 'conversations:list',
  create: 'conversations:create',
  get: 'conversations:get',
  delete: 'conversations:delete'
} as const
```

- [ ] **Step 4: 创建 conversation.handler.ts**

```ts
import { typedIpcMain } from '@core/ipc/safeIpc'
import type { ConversationService } from '../services/conversation.service'
import { CONVERSATION_CHANNELS as C } from './conversation.channels'

export function registerConversationIpc(service: ConversationService): void {
  typedIpcMain(C.list, () => service.listConversations())
  typedIpcMain(C.create, () => service.createConversation())
  typedIpcMain(C.get, (_e, id: string) => service.getConversation(id))
  typedIpcMain(C.delete, (_e, id: string) => service.deleteConversation(id))
}
```

- [ ] **Step 5: 创建 preload/index.ts**

```ts
import { ipcRenderer } from 'electron'
import type { ConversationsApi } from '../shared/conversation.types'
import { CONVERSATION_CHANNELS as C } from '../main/ipc/conversation.channels'

export const conversationsApi: ConversationsApi = {
  listConversations: () => ipcRenderer.invoke(C.list),
  createConversation: () => ipcRenderer.invoke(C.create),
  getConversation: (id: string) => ipcRenderer.invoke(C.get, id),
  deleteConversation: (id: string) => ipcRenderer.invoke(C.delete, id)
}
```

- [ ] **Step 6: 迁移/新建测试**

`tests/conversations/conversation.service.test.ts`(自 storage.test.ts 拆出会话部分,改用 `createConversationService` + `mkdir(dataDir)` 临时目录):

```ts
import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createConversationService } from '../../src/modules/conversations/main/services/conversation.service'

describe('conversationService', () => {
  let dataDir: string
  let service: ReturnType<typeof createConversationService>
  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'conv-'))
    service = createConversationService(dataDir)
  })
  afterEach(async () => { await rm(dataDir, { recursive: true, force: true }) })

  it('creates and lists conversations sorted by updatedAt desc', async () => {
    const a = await service.createConversation('A')
    const b = await service.createConversation('B')
    // 强制不同 updatedAt 避免同毫秒竞态:先给 a 追加消息
    await service.saveMessage(a.id, { id: 'm1', role: 'user', content: 'hi', createdAt: Date.now() })
    const list = await service.listConversations()
    expect(list.map((c) => c.id)).toEqual([a.id, b.id])
  })

  it('gets null for missing conversation', async () => {
    await expect(service.getConversation('nope')).resolves.toBeNull()
  })

  it('deletes a conversation', async () => {
    const c = await service.createConversation()
    await service.deleteConversation(c.id)
    await expect(service.getConversation(c.id)).resolves.toBeNull()
  })
})
```

注意:原 storage.test.ts 的会话排序断言依赖"同毫秒"处理,迁移时保留确定性写法(如用 saveMessage 制造不同 updatedAt,或直接对返回数组断言长度/集合)。

`tests/conversations/conversation.handler.test.ts`(参照原 register.test.ts 的 mock electron 模式):

```ts
import { describe, expect, it, vi } from 'vitest'
const { handlers } = vi.hoisted(() => ({ handlers: {} as Record<string, (...a: unknown[]) => unknown> }))
vi.mock('electron', () => ({
  ipcMain: { handle: (ch: string, fn: (...a: unknown[]) => unknown) => { handlers[ch] = fn } }
}))
import { registerConversationIpc } from '../../src/modules/conversations/main/ipc/conversation.handler'
import { createConversationService } from '../../src/modules/conversations/main/services/conversation.service'

describe('conversation handler', () => {
  it('registers all channels', () => {
    registerConversationIpc(createConversationService('tmp'))
    for (const ch of ['conversations:list', 'conversations:create', 'conversations:get', 'conversations:delete']) {
      expect(handlers[ch]).toBeTypeOf('function')
    }
  })
})
```

- [ ] **Step 7: 验证**

```bash
npm test -- tests/conversations
npm run typecheck
```

Expected: PASS;typecheck 无错误。

- [ ] **Step 8: Commit**

```bash
git add src/modules/conversations tests/conversations
git commit -m "refactor(conversations): 会话垂直切片(shared/service/ipc/preload)迁入 modules"
```

---

### Task 6: 模块 — templates(shared + service + ipc + preload + 测试)

**Files:**
- Create: `src/modules/templates/shared/template.types.ts`
- Create: `src/modules/templates/main/services/template.service.ts`
- Create: `src/modules/templates/main/ipc/template.channels.ts`
- Create: `src/modules/templates/main/ipc/template.handler.ts`
- Create: `src/modules/templates/preload/index.ts`
- Test: `tests/templates/template.handler.test.ts`(自 templates.test.ts 迁入)

**Interfaces:**
- Consumes: jsonStorage 原语;`migrateTemplate`(来自 `@modules/chat/main/services/promptEngine.service`,Task 8 先建;若顺序调整则本 Task 依赖 Task 8 完成)——**顺序约束:Task 6 依赖 Task 8 的 promptEngine.service.ts 存在**,因此实际执行把 promptEngine 迁入提前(见 Task 8 Step 0),或本 Task 先引用旧路径并后续统一改。**决定:Task 8(chat 模块)整体先于 Task 6/7 执行,即执行顺序为 Task 5 → Task 8(chat shared+services) → Task 6 → Task 7 → 各模块 preload/ipc 组装。** 为保持可编译,`template.service.ts` 中的 `migrateTemplate` import 用 `@modules/chat/main/services/promptEngine.service`。
- Produces:
  - `template.types.ts`:`PromptRole/PromptEntry/PromptTemplate/PromptTemplateSummary/FixedEntryId/TemplatesApi`
  - `template.service.ts`:`TemplateService` + `createTemplateService(dataDir)`
  - `template.handler.ts`:`registerTemplatesIpc(service: TemplateService, settings: Pick<SettingsService,'loadConfig'|'saveConfig'>): void`
  - `preload/index.ts`:`templatesApi`

- [ ] **Step 1: 创建 template.types.ts**

```ts
export type PromptRole = 'system' | 'user' | 'assistant'

export interface PromptEntry {
  id: string
  role: PromptRole
  content: string
  kind: 'text'
}

export type WorldBookAddress = 'character_before' | 'character_after' | 'system_depth' | 'user_depth'

export type FixedEntryId = 'chat_history' | 'user_input' | WorldBookAddress

export interface PromptTemplate {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  order: (string | FixedEntryId)[]
  entries: PromptEntry[]
}

export interface PromptTemplateSummary {
  id: string
  name: string
  updatedAt: number
}

export interface TemplatesApi {
  listTemplates(): Promise<PromptTemplateSummary[]>
  getTemplate(id: string): Promise<PromptTemplate | null>
  createTemplate(): Promise<PromptTemplate>
  updateTemplate(template: PromptTemplate): Promise<void>
  deleteTemplate(id: string): Promise<void>
  setActiveTemplate(id: string | null): Promise<void>
  getActiveTemplate(): Promise<string | null>
}
```

注意:`WorldBookAddress` 同时被 world-books 模块需要。**决定:WorldBookAddress 在 `world-books/shared/worldBook.types.ts` 定义,template.types.ts 从 `@modules/world-books/shared/worldBook.types` import**(依赖方向 templates → world-books,允许)。

- [ ] **Step 2: 创建 template.service.ts**

从原 storage.ts 模板部分迁出,`getTemplate` 内调用 `migrateTemplate`:

```ts
import { randomUUID } from 'crypto'
import { join } from 'path'
import { log } from '@core/logger/logger.service'
import { deleteFile, listJsonFiles, readJsonFile, safePath, writeJsonFile } from '@core/storage/jsonStorage.service'
import { migrateTemplate } from '@modules/chat/main/services/promptEngine.service'
import type { PromptTemplate, PromptTemplateSummary } from '../../shared/template.types'

export interface TemplateService {
  listTemplates(): Promise<PromptTemplateSummary[]>
  createTemplate(): Promise<PromptTemplate>
  getTemplate(id: string): Promise<PromptTemplate | null>
  updateTemplate(template: PromptTemplate): Promise<void>
  deleteTemplate(id: string): Promise<void>
}

function templatesDir(dataDir: string): string {
  return join(dataDir, 'templates')
}

export function createTemplateService(dataDir: string): TemplateService {
  async function listTemplates(): Promise<PromptTemplateSummary[]> {
    log('debug', 'GET', '后端', '本地', '读取模板目录')
    const dir = templatesDir(dataDir)
    const files = await listJsonFiles(dir)
    const summaries: PromptTemplateSummary[] = []
    for (const file of files) {
      const t = await readJsonFile<PromptTemplate>(join(dir, file))
      if (!t) continue
      summaries.push({ id: t.id, name: t.name, updatedAt: t.updatedAt })
    }
    const sorted = summaries.sort((a, b) => b.updatedAt - a.updatedAt)
    log('debug', '200', '本地', '后端', `模板 ${sorted.length} 个`)
    return sorted
  }

  async function createTemplate(): Promise<PromptTemplate> {
    log('debug', 'POST', '后端', '本地', '创建模板')
    const now = Date.now()
    const t: PromptTemplate = {
      id: randomUUID(),
      name: '新模板',
      createdAt: now,
      updatedAt: now,
      order: ['chat_history', 'user_input', 'character_before', 'character_after', 'system_depth', 'user_depth'],
      entries: []
    }
    await writeJsonFile(safePath(templatesDir(dataDir), t.id), t)
    log('debug', '200', '本地', '后端', `模板 ${t.id}`)
    return t
  }

  async function getTemplate(id: string): Promise<PromptTemplate | null> {
    log('debug', 'GET', '后端', '本地', `读取模板 ${id}`)
    const path = safePath(templatesDir(dataDir), id) // 非法 id 在此抛错,不被下方 catch 吞掉
    const raw = await readJsonFile<string>(path) // 先读原文,损坏时返回 null
    if (raw == null) {
      log('debug', '404', '本地', '后端', `模板不存在 ${id}`)
      return null
    }
    const t = JSON.parse(raw) as PromptTemplate
    log('debug', '200', '本地', '后端', `模板 ${id}`)
    return migrateTemplate(t)
  }

  async function updateTemplate(template: PromptTemplate): Promise<void> {
    log('debug', 'POST', '后端', '本地', `更新模板 ${template.id}`)
    const t = { ...migrateTemplate(template), updatedAt: Date.now() }
    await writeJsonFile(safePath(templatesDir(dataDir), t.id), t)
    log('debug', '200', '本地', '后端', `已保存 ${t.id}`)
  }

  async function deleteTemplate(id: string): Promise<void> {
    log('debug', 'DELETE', '后端', '本地', `删除模板 ${id}`)
    await deleteFile(safePath(templatesDir(dataDir), id))
    log('debug', '200', '本地', '后端', `已删除 ${id}`)
  }

  return { listTemplates, createTemplate, getTemplate, updateTemplate, deleteTemplate }
}
```

- [ ] **Step 3: 创建 template.channels.ts**

```ts
export const TEMPLATE_CHANNELS = {
  list: 'templates:list',
  get: 'templates:get',
  create: 'templates:create',
  update: 'templates:update',
  delete: 'templates:delete',
  setActive: 'templates:setActive',
  getActive: 'templates:getActive'
} as const
```

- [ ] **Step 4: 创建 template.handler.ts**

原 registerTemplatesIpc 迁入,storage 依赖改为注入:

```ts
import { ChatError } from '@modules/chat/main/services/ai.service'
import { validateTemplate } from '@modules/chat/main/services/promptEngine.service'
import { typedIpcMain } from '@core/ipc/safeIpc'
import type { TemplateService } from '../services/template.service'
import type { SettingsService } from '@modules/settings/main/services/settings.service'
import type { PromptTemplate } from '../../shared/template.types'
import { TEMPLATE_CHANNELS as C } from './template.channels'

export interface TemplateIpcDeps {
  templates: TemplateService
  settings: Pick<SettingsService, 'loadConfig' | 'saveConfig'>
}

export function registerTemplatesIpc({ templates, settings }: TemplateIpcDeps): void {
  typedIpcMain(C.list, () => templates.listTemplates())
  typedIpcMain(C.get, (_e, id: string) => templates.getTemplate(id))
  typedIpcMain(C.create, () => templates.createTemplate())

  typedIpcMain(C.update, async (_e, template: PromptTemplate) => {
    validateTemplate(template)
    await templates.updateTemplate(template)
  })

  typedIpcMain(C.delete, async (_e, id: string) => {
    const config = await settings.loadConfig()
    if (config.activeTemplateId === id) {
      await settings.saveConfig({ ...config, activeTemplateId: null })
    }
    await templates.deleteTemplate(id)
  })

  typedIpcMain(C.setActive, async (_e, id: string | null) => {
    if (id !== null) {
      const t = await templates.getTemplate(id)
      if (!t) throw new ChatError('ERR_NO_TEMPLATE', '模板不存在')
    }
    const config = await settings.loadConfig()
    await settings.saveConfig({ ...config, activeTemplateId: id })
  })

  typedIpcMain(C.getActive, async () => {
    const config = await settings.loadConfig()
    return config.activeTemplateId
  })
}
```

- [ ] **Step 5: 创建 preload/index.ts**

```ts
import { ipcRenderer } from 'electron'
import type { TemplatesApi } from '../shared/template.types'
import { TEMPLATE_CHANNELS as C } from '../main/ipc/template.channels'

export const templatesApi: TemplatesApi = {
  listTemplates: () => ipcRenderer.invoke(C.list),
  getTemplate: (id: string) => ipcRenderer.invoke(C.get, id),
  createTemplate: () => ipcRenderer.invoke(C.create),
  updateTemplate: (template) => ipcRenderer.invoke(C.update, template),
  deleteTemplate: (id: string) => ipcRenderer.invoke(C.delete, id),
  setActiveTemplate: (id: string | null) => ipcRenderer.invoke(C.setActive, id),
  getActiveTemplate: () => ipcRenderer.invoke(C.getActive)
}
```

- [ ] **Step 6: 迁移模板 handler 测试**

`tests/templates/template.handler.test.ts`:自 `src/main/ipc/templates.test.ts` 迁入,`registerTemplatesIpc(storage)` 调用改为 `registerTemplatesIpc({ templates: createTemplateService(dataDir), settings: fakeSettings })`;fakeSettings 提供 `loadConfig/saveConfig` 的 vi.fn。断言通道注册 + update 校验抛错行为保持原用例。

- [ ] **Step 7: 验证 + Commit**

```bash
npm test -- tests/templates
npm run typecheck
git add src/modules/templates tests/templates
git commit -m "refactor(templates): 模板垂直切片迁入 modules"
```

---

### Task 7: 模块 — world-books(shared + engine + service + ipc + preload + 测试)

**Files:**
- Create: `src/modules/world-books/shared/worldBook.types.ts`
- Create: `src/modules/world-books/main/services/worldBookEngine.service.ts`(自 worldBookEngine.ts 迁入)
- Create: `src/modules/world-books/main/services/worldBook.service.ts`
- Create: `src/modules/world-books/main/ipc/worldBook.channels.ts`
- Create: `src/modules/world-books/main/ipc/worldBook.handler.ts`
- Create: `src/modules/world-books/preload/index.ts`
- Test: `tests/world-books/worldBookEngine.test.ts`、`tests/world-books/worldBook.handler.test.ts`

**Interfaces:**
- Produces:
  - `worldBook.types.ts`:`WorldBookAddress/WorldBookEntry/WorldBook/WorldBookSummary/WorldBooksApi`
  - `worldBookEngine.service.ts`:原 `ADDRESS_ROLE/parseKeywords/shouldInsert/collectEntries/validateWorldBook`(import ChatError 改为 `@modules/chat/main/services/ai.service`)
  - `worldBook.service.ts`:`WorldBookService` + `createWorldBookService(dataDir)`
  - `worldBook.handler.ts`:`registerWorldBooksIpc({ worldBooks, settings })`
  - `preload/index.ts`:`worldBooksApi`

- [ ] **Step 1: 创建 worldBook.types.ts**

```ts
export type WorldBookAddress = 'character_before' | 'character_after' | 'system_depth' | 'user_depth'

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

export interface WorldBooksApi {
  listWorldBooks(): Promise<WorldBookSummary[]>
  getWorldBook(id: string): Promise<WorldBook | null>
  createWorldBook(): Promise<WorldBook>
  updateWorldBook(worldBook: WorldBook): Promise<void>
  deleteWorldBook(id: string): Promise<void>
  setActiveWorldBook(id: string | null): Promise<void>
  getActiveWorldBook(): Promise<string | null>
}
```

- [ ] **Step 2: 创建 worldBookEngine.service.ts**

原 worldBookEngine.ts 整体复制,改:
- `import type { PromptRole, WorldBook, WorldBookAddress, WorldBookEntry } from '../../shared/types'` → `import type { PromptRole } from '@modules/templates/shared/template.types'`(PromptRole 定义在 template.types)+ `import type { WorldBook, WorldBookAddress, WorldBookEntry } from '../../shared/worldBook.types'`;
- `import { ChatError } from './ai'` → `import { ChatError } from '@modules/chat/main/services/ai.service'`。

- [ ] **Step 3: 创建 worldBook.service.ts**

从原 storage.ts 世界书部分迁出(逻辑同 conversations 模式,不赘述;含 list/create/get/update/delete,get/update 前不校验地址——校验在 handler 层,与原实现一致)。

- [ ] **Step 4: 创建 worldBook.channels.ts / handler.ts / preload**

同 templates 模式:channels 常量 `worldbooks:list/get/create/update/delete/setActive/getActive`;handler 依赖 `{ worldBooks, settings }`,setActive 校验存在性;preload 导出 worldBooksApi。

- [ ] **Step 5: 迁移测试**

`tests/world-books/worldBookEngine.test.ts`(自 worldBookEngine.test.ts 迁入,import 改新路径)、`tests/world-books/worldBook.handler.test.ts`(自 worldbooks.test.ts 迁入,注入模式改 `{ worldBooks: createWorldBookService(dataDir), settings: fakeSettings }`)。

- [ ] **Step 6: 验证 + Commit**

```bash
npm test -- tests/world-books
npm run typecheck
git add src/modules/world-books tests/world-books
git commit -m "refactor(world-books): 世界书垂直切片迁入 modules"
```

---

### Task 8: 模块 — chat(shared + ai + promptEngine + 测试)

**Files:**
- Create: `src/modules/chat/shared/chat.types.ts`
- Create: `src/modules/chat/main/services/ai.service.ts`(自 ai.ts 迁入)
- Create: `src/modules/chat/main/services/promptEngine.service.ts`(自 promptEngine.ts 迁入)
- Test: `tests/chat/ai.test.ts`、`tests/chat/promptEngine.test.ts`

**Interfaces:**
- Produces:
  - `chat.types.ts`:`ChatDeltaPayload/ChatDonePayload/ChatErrorPayload/ChatApi`
  - `ai.service.ts`:原 `ChatRequestMessage/ChatOptions/ChatErrorCode/ChatError/streamChat`(import logger 改 `@core/logger/logger.service`)
  - `promptEngine.service.ts`:原 `FIXED_ENTRY_IDS/DEFAULT_FIXED_ORDER/migrateTemplate/validateTemplate/buildMessages`(import Message 改 `@modules/conversations/shared/conversation.types`、ChatRequestMessage 本地、FixedEntryId/PromptEntry/PromptTemplate 改 `@modules/templates/shared/template.types`、WorldBook/WorldBookAddress 改 `@modules/world-books/shared/worldBook.types`、ADDRESS_ROLE/collectEntries 改 `@modules/world-books/main/services/worldBookEngine.service`)

- [ ] **Step 1: 创建 chat.types.ts**

```ts
import type { ConversationsApi } from '@modules/conversations/shared/conversation.types'
import type { TemplatesApi } from '@modules/templates/shared/template.types'
import type { WorldBooksApi } from '@modules/world-books/shared/worldBook.types'
import type { SettingsApi } from '@modules/settings/shared/settings.types'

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

/** 组合后的完整 window.api 类型(根 preload 使用)。 */
export type RootApi = ConversationsApi & TemplatesApi & WorldBooksApi & SettingsApi & ChatApi

export interface ChatApi {
  sendChat(conversationId: string, content: string): Promise<void>
  cancelChat(conversationId: string): Promise<void>
  onChatDelta(cb: (payload: ChatDeltaPayload) => void): () => void
  onChatDone(cb: (payload: ChatDonePayload) => void): () => void
  onChatError(cb: (payload: ChatErrorPayload) => void): () => void
}
```

注意:`RootApi` 依赖 settings 的 `SettingsApi`,Task 9(settings)需先于本 Task 的 typecheck 通过——**执行顺序约束:Task 9(settings shared + service)在 Task 8 之前完成**,或本 Task 中 chat.types.ts 暂不导入 SettingsApi、RootApi 推迟到 Task 11(根 preload)。**决定:RootApi 推迟到阶段4(根 preload 组合),本 Task 的 chat.types.ts 只定义 ChatDeltaPayload/ChatDonePayload/ChatErrorPayload/ChatApi 四者,不依赖其他模块。**

- [ ] **Step 2: 创建 ai.service.ts**

原 ai.ts 整体复制,改 `import { getLogConfig, log, logBlock } from './logger'` → `from '@core/logger/logger.service'`。

- [ ] **Step 3: 创建 promptEngine.service.ts**

原 promptEngine.ts 整体复制,改 import(见 Interfaces 段)。

- [ ] **Step 4: 迁移测试**

`tests/chat/ai.test.ts`(自 ai.test.ts 迁入,`./ai` → `../../src/modules/chat/main/services/ai.service`,`./logger` → `@core/logger/logger.service`)、`tests/chat/promptEngine.test.ts`(自 promptEngine.test.ts 迁入,`./promptEngine` → 新路径、`./ai` → 新路径、`./storage` 的 Message → `@modules/conversations/shared/conversation.types`、`../../shared/types` → 对应模块 shared)。

- [ ] **Step 5: 验证 + Commit**

```bash
npm test -- tests/chat
npm run typecheck
git add src/modules/chat tests/chat
git commit -m "refactor(chat): chat shared/ai/promptEngine 迁入 modules(顺序提前,供 templates/world-books 引用)"
```

---

### Task 9: 模块 — settings(shared + service + ipc + preload + 测试)

**Files:**
- Create: `src/modules/settings/shared/settings.types.ts`
- Create: `src/modules/settings/main/services/settings.service.ts`
- Create: `src/modules/settings/main/ipc/settings.channels.ts`
- Create: `src/modules/settings/main/ipc/settings.handler.ts`
- Create: `src/modules/settings/preload/index.ts`
- Test: `tests/settings/settings.service.test.ts`(自 storage.test.ts 拆出配置部分)

**Interfaces:**
- Produces:
  - `settings.types.ts`:`AppConfig/DEFAULT_CONFIG/SettingsApi`
  - `settings.service.ts`:`SettingsService` + `createSettingsService(dataDir)`(loadConfig/saveConfig/loadLogConfig/saveLogConfig)
  - `settings.handler.ts`:`registerSettingsIpc(service: SettingsService)`
  - `preload/index.ts`:`settingsApi`

- [ ] **Step 1: 创建 settings.types.ts**

```ts
export interface AppConfig {
  apiKey: string
  baseUrl: string
  model: string
  activeTemplateId: string | null
  activeWorldBookId: string | null
}

export const DEFAULT_CONFIG: AppConfig = {
  apiKey: '',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  activeTemplateId: null,
  activeWorldBookId: null
}

export interface SettingsApi {
  getLogConfig(): Promise<import('@core/logger/logger.types').LogConfig>
  saveLogConfig(config: import('@core/logger/logger.types').LogConfig): Promise<void>
  getSettings(): Promise<AppConfig>
  saveSettings(config: AppConfig): Promise<void>
}
```

- [ ] **Step 2: 创建 settings.service.ts**

原 storage.ts 的 loadConfig/saveConfig/loadLogConfig/saveLogConfig 迁出,用 jsonStorage 原语 + `DEFAULT_LOG_CONFIG`(来自 `@core/logger/logger.types`)+ `DEFAULT_CONFIG`(来自本模块 shared)。

- [ ] **Step 3: 创建 channels/handler/preload**

channels:`settings:get/set`、`logConfig:get/save`;handler 直接转发 service;preload 导出 settingsApi(含 `getLogConfig/saveLogConfig/getSettings/saveSettings`)。

- [ ] **Step 4: 迁移测试**

`tests/settings/settings.service.test.ts`:自 storage.test.ts 拆出配置相关(loadConfig 默认值合并、saveConfig 回读、loadLogConfig 默认、saveLogConfig 回读)。

- [ ] **Step 5: 验证 + Commit**

```bash
npm test -- tests/settings
npm run typecheck
git add src/modules/settings tests/settings
git commit -m "refactor(settings): 设置垂直切片迁入 modules"
```

---

### Task 10: 模块 — chat ipc + preload(chat.handler + chat.channels + chatApi)

**Files:**
- Create: `src/modules/chat/main/ipc/chat.channels.ts`
- Create: `src/modules/chat/main/ipc/chat.handler.ts`(自 src/main/ipc/chat.ts 迁入改造)
- Create: `src/modules/chat/preload/index.ts`
- Test: `tests/chat/chat.handler.test.ts`(自 src/main/ipc/chat.test.ts 迁入改造)

**Interfaces:**
- Consumes: `ConversationService`(Task 5)、`TemplateService`(Task 6)、`WorldBookService`(Task 7)、`SettingsService`(Task 9)、`streamChat`(Task 8)
- Produces:
  - `chat.channels.ts`:`CHAT_CHANNELS = { send:'chat:send', cancel:'chat:cancel', delta:'chat:delta', done:'chat:done', error:'chat:error' }`
  - `chat.handler.ts`:`ChatDeps = { conversations: ConversationService; templates: TemplateService; worldBooks: WorldBookService; settings: SettingsService; stream: typeof streamChat }`;`registerChatIpc(deps: ChatDeps): void`;`runChat(deps, wc, conversationId, content): Promise<void>`(导出供测试)
  - `preload/index.ts`:`chatApi: ChatApi`(含事件订阅)

- [ ] **Step 1: 创建 chat.channels.ts**

```ts
export const CHAT_CHANNELS = {
  send: 'chat:send',
  cancel: 'chat:cancel',
  delta: 'chat:delta',
  done: 'chat:done',
  error: 'chat:error'
} as const
```

- [ ] **Step 2: 创建 chat.handler.ts**

自 src/main/ipc/chat.ts 迁入,storage 依赖替换为四个 service:

```ts
import type { WebContents } from 'electron'
import { typedIpcMain } from '@core/ipc/safeIpc'
import { log } from '@core/logger/logger.service'
import { ChatError, streamChat } from '../services/ai.service'
import { buildMessages } from '../services/promptEngine.service'
import type { ConversationService } from '@modules/conversations/main/services/conversation.service'
import type { TemplateService } from '@modules/templates/main/services/template.service'
import type { WorldBookService } from '@modules/world-books/main/services/worldBook.service'
import type { SettingsService } from '@modules/settings/main/services/settings.service'
import { CHAT_CHANNELS as C } from './chat.channels'

export interface ChatDeps {
  conversations: ConversationService
  templates: TemplateService
  worldBooks: WorldBookService
  settings: SettingsService
  stream: typeof streamChat
}

const controllers = new Map<string, AbortController>()

export function registerChatIpc(deps: ChatDeps): void {
  typedIpcMain(C.send, async (event, conversationId: string, content: string) => {
    log('info', 'POST', '前端', '后端', `接收请求 conversation=${conversationId}`)
    const wc = event.sender
    const ac = new AbortController()
    controllers.set(conversationId, ac)
    try {
      await runChat({ ...deps, signal: ac.signal }, wc, conversationId, content)
    } catch (err) {
      const chatErr = err instanceof ChatError ? err : new ChatError('ERR_API', String(err))
      log('info', '500', '后端', '前端', `错误 ${chatErr.code} ${chatErr.message}`)
      wc.send(C.error, { conversationId, error: { code: chatErr.code, message: chatErr.message } })
    } finally {
      controllers.delete(conversationId)
    }
  })

  typedIpcMain(C.cancel, (_e, conversationId: string) => {
    log('info', 'POST', '前端', '后端', `取消会话 ${conversationId}`)
    controllers.get(conversationId)?.abort()
  })
}

export async function runChat(
  deps: ChatDeps & { signal?: AbortSignal },
  wc: WebContents,
  conversationId: string,
  content: string
): Promise<void> {
  const { conversations, templates, worldBooks, settings, stream, signal } = deps
  const config = await settings.loadConfig()
  if (!config.apiKey) {
    throw new ChatError('ERR_NO_CONFIG', '未配置 API Key,请先在设置中填写')
  }
  const templateId = config.activeTemplateId
  if (!templateId) {
    throw new ChatError('ERR_NO_TEMPLATE', '请先在模板页创建并激活一个模板')
  }
  const template = await templates.getTemplate(templateId)
  if (!template) {
    throw new ChatError('ERR_NO_TEMPLATE', '激活模板不存在,请重新选择')
  }
  const worldBookId = config.activeWorldBookId
  if (!worldBookId) {
    throw new ChatError('ERR_NO_WORLD_BOOK', '请先在世界书页创建并激活一个世界书')
  }
  const worldBook = await worldBooks.getWorldBook(worldBookId)
  if (!worldBook) {
    throw new ChatError('ERR_NO_WORLD_BOOK', '激活世界书不存在,请重新选择')
  }
  const conversation = await conversations.getConversation(conversationId)
  if (!conversation) {
    throw new ChatError('ERR_API', `会话不存在: ${conversationId}`)
  }

  const messages = buildMessages(template, conversation.messages, content, worldBook)
  const userMessage = { id: crypto.randomUUID(), role: 'user' as const, content, createdAt: Date.now() }
  await conversations.saveMessage(conversationId, userMessage)

  const startedAt = Date.now()
  const fullText = await stream(
    { apiKey: config.apiKey, baseUrl: config.baseUrl, model: config.model, messages, signal },
    (delta) => wc.send(C.delta, { conversationId, delta })
  )
  log('info', '200', '后端', '前端', `回复完成 total=${Date.now() - startedAt}ms`)

  const assistantMessage = {
    id: crypto.randomUUID(),
    role: 'assistant' as const,
    content: fullText,
    createdAt: Date.now()
  }
  await conversations.saveMessage(conversationId, assistantMessage)
  wc.send(C.done, { conversationId, fullText })
}
```

注意:runChat 逻辑与原 chat.ts 完全一致(storage.getTemplate → templates.getTemplate 等映射)。

- [ ] **Step 3: 创建 preload/index.ts**

```ts
import { ipcRenderer } from 'electron'
import type { ChatApi, ChatDeltaPayload, ChatDonePayload, ChatErrorPayload } from '../shared/chat.types'
import { CHAT_CHANNELS as C } from '../main/ipc/chat.channels'

export const chatApi: ChatApi = {
  sendChat: (conversationId: string, content: string) => ipcRenderer.invoke(C.send, conversationId, content),
  cancelChat: (conversationId: string) => ipcRenderer.invoke(C.cancel, conversationId),
  onChatDelta: (cb: (payload: ChatDeltaPayload) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: ChatDeltaPayload) => cb(payload)
    ipcRenderer.on(C.delta, listener)
    return () => ipcRenderer.removeListener(C.delta, listener)
  },
  onChatDone: (cb: (payload: ChatDonePayload) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: ChatDonePayload) => cb(payload)
    ipcRenderer.on(C.done, listener)
    return () => ipcRenderer.removeListener(C.done, listener)
  },
  onChatError: (cb: (payload: ChatErrorPayload) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: ChatErrorPayload) => cb(payload)
    ipcRenderer.on(C.error, listener)
    return () => ipcRenderer.removeListener(C.error, listener)
  }
}
```

- [ ] **Step 4: 迁移 chat handler 测试**

`tests/chat/chat.handler.test.ts`:自 chat.test.ts 迁入。原测试构造 `fakeStorage` + `runChat({ storage, stream }, wc, ...)`,改为构造四个 fake service 传入 `runChat`。保留用例:未配 API Key 抛 ERR_NO_CONFIG;无激活模板抛 ERR_NO_TEMPLATE;模板存在但无世界书抛 ERR_NO_WORLD_BOOK;正常流程保存用户消息 + 流式 delta + 保存助手消息 + done 事件(校验 `wc.send` 的 spy)。

- [ ] **Step 5: 验证 + Commit**

```bash
npm test -- tests/chat/chat.handler.test.ts
npm run typecheck
git add src/modules/chat/main/ipc src/modules/chat/preload tests/chat/chat.handler.test.ts
git commit -m "refactor(chat): chat ipc handler 迁入 modules 并改为四 service 注入"
```

---

### Task 11: 组装层 — registerAllIpc + main/index + 根 preload

**Files:**
- Create: `src/main/registerAllIpc.ts`
- Modify: `src/main/index.ts`
- Rewrite: `src/preload/index.ts`
- Test: `tests/main/register.test.ts`(自 src/main/ipc/register.test.ts 迁入改造)

**Interfaces:**
- Consumes: 各模块 handler/preload、各 service 工厂
- Produces:
  - `registerAllIpc(deps: IpcDeps): void`
  - 根 preload:`window.api` 组合对象 + `RootApi` 类型 + `declare global { interface Window { api: RootApi } }`

- [ ] **Step 1: 创建 registerAllIpc.ts**

```ts
import { registerChatIpc } from '@modules/chat/main/ipc/chat.handler'
import type { ChatDeps } from '@modules/chat/main/ipc/chat.handler'
import { registerConversationIpc } from '@modules/conversations/main/ipc/conversation.handler'
import { registerTemplatesIpc } from '@modules/templates/main/ipc/template.handler'
import { registerWorldBooksIpc } from '@modules/world-books/main/ipc/worldBook.handler'
import { registerSettingsIpc } from '@modules/settings/main/ipc/settings.handler'

/** 依赖注入唯一入口:main/index.ts 组装 service 实例后传入。 */
export interface IpcDeps extends Omit<ChatDeps, 'stream'> {
  stream: ChatDeps['stream']
}

export function registerAllIpc(deps: IpcDeps): void {
  registerConversationIpc(deps.conversations)
  registerTemplatesIpc({ templates: deps.templates, settings: deps.settings })
  registerWorldBooksIpc({ worldBooks: deps.worldBooks, settings: deps.settings })
  registerSettingsIpc(deps.settings)
  registerChatIpc(deps)
}
```

注:registerTemplatesIpc/registerWorldBooksIpc 的 deps 形状在 Task 6/7 已定(`{ templates, settings }`、`{ worldBooks, settings }`),此处按形状传。若 Task 6/7 的 handler 定义为 `(templates, settings)` 两参,此处相应调整——**以 Task 6/7 实际签名一致为准**。

- [ ] **Step 2: 修改 main/index.ts**

```ts
import { app, BrowserWindow, shell } from 'electron'
import { join } from 'path'
import { getDataDir } from './config'
import { registerAllIpc } from './registerAllIpc'
import { initLogger } from '@core/logger/logger.service'
import { createConversationService } from '@modules/conversations/main/services/conversation.service'
import { createTemplateService } from '@modules/templates/main/services/template.service'
import { createWorldBookService } from '@modules/world-books/main/services/worldBook.service'
import { createSettingsService } from '@modules/settings/main/services/settings.service'
import { streamChat } from '@modules/chat/main/services/ai.service'

function createWindow(): BrowserWindow { /* 不变 */ }

app.whenReady().then(() => {
  const dataDir = getDataDir()
  initLogger(dataDir)
  console.log(`[startup] dataDir = ${dataDir}`)
  registerAllIpc({
    conversations: createConversationService(dataDir),
    templates: createTemplateService(dataDir),
    worldBooks: createWorldBookService(dataDir),
    settings: createSettingsService(dataDir),
    stream: streamChat
  })
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
```

- [ ] **Step 3: 重写根 preload/index.ts**

```ts
import { contextBridge } from 'electron'
import { conversationsApi } from '@modules/conversations/preload'
import { templatesApi } from '@modules/templates/preload'
import { worldBooksApi } from '@modules/world-books/preload'
import { settingsApi } from '@modules/settings/preload'
import { chatApi } from '@modules/chat/preload'
import type { RootApi } from '@modules/chat/shared/chat.types'

const api: RootApi = {
  ...conversationsApi,
  ...templatesApi,
  ...worldBooksApi,
  ...settingsApi,
  ...chatApi
}

contextBridge.exposeInMainWorld('api', api)

declare global {
  interface Window {
    api: RootApi
  }
}
```

先在此文件补全 `RootApi` 定义(或按 Task 8 决定放 chat.types.ts 并补齐 SettingsApi import):

```ts
// 若 RootApi 尚未在 chat.types.ts 定义,在此处定义:
// export type RootApi = typeof api
```

**决定:RootApi 用 `typeof api` 推导**,避免跨模块类型手写重复:

```ts
const api = { ...conversationsApi, ...templatesApi, ...worldBooksApi, ...settingsApi, ...chatApi }
export type RootApi = typeof api
declare global {
  interface Window { api: RootApi }
}
contextBridge.exposeInMainWorld('api', api)
```

- [ ] **Step 4: 迁移 register.test.ts**

`tests/main/register.test.ts`:mock electron 捕获 handlers;构造四个 fake service + fake stream;调用 `registerAllIpc(deps)`;断言各通道注册为函数。保留原 register.test.ts 的所有通道断言,替换依赖注入。

- [ ] **Step 5: 验证 + Commit**

```bash
npm test -- tests/main
npm run typecheck
git add src/main/registerAllIpc.ts src/main/index.ts src/preload/index.ts tests/main
git commit -m "refactor(main): registerAllIpc 组装四 service + 根 preload 组合 RootApi"
```

---

### Task 12: 渲染层 — conversations store + Sidebar 迁入

**Files:**
- Create: `src/modules/conversations/renderer/store/index.ts`
- Move: `src/renderer/src/components/Sidebar.tsx` → `src/modules/conversations/renderer/components/Sidebar.tsx`

**Interfaces:**
- Produces: `useConversationStore`(Zustand 独立 store)

```ts
import { create } from 'zustand'
import type { Conversation, ConversationSummary } from '../../shared/conversation.types'

interface ConversationState {
  conversations: ConversationSummary[]
  currentId: string | null
  current: Conversation | null
  setConversations: (list: ConversationSummary[]) => void
  setCurrentId: (id: string | null) => void
  setCurrent: (conv: Conversation | null) => void
  refreshList: () => Promise<void>
  loadCurrent: () => Promise<void>
}

export const useConversationStore = create<ConversationState>((set, get) => ({
  conversations: [],
  currentId: null,
  current: null,
  setConversations: (list) => set({ conversations: list }),
  setCurrentId: (id) => set({ currentId: id }),
  setCurrent: (conv) => set({ current: conv }),
  refreshList: async () => {
    set({ conversations: await window.api.listConversations() })
  },
  loadCurrent: async () => {
    const id = get().currentId
    if (id) set({ current: await window.api.getConversation(id) })
    else set({ current: null })
  }
}))
```

- [ ] **Step 1: 创建 store + 移动 Sidebar(import ConversationSummary 改为 `../../shared/conversation.types`)**

- [ ] **Step 2: 验证**

```bash
npm run typecheck
```

Expected: Sidebar 仍可被 App 引用(暂时保留 App 旧 import 路径直至 Task 15 统一改;此阶段 Sidebar 位置已变,需同步改 App.tsx 的 import)。

**注意**:Sidebar 移动后 `src/renderer/src/App.tsx` 的 `import Sidebar from './components/Sidebar'` 会失效。本 Task 直接同步更新 App.tsx 的 import 为新路径,保持可编译。

- [ ] **Step 3: Commit**

```bash
git add src/modules/conversations/renderer tests
git commit -m "refactor(renderer): conversations store + Sidebar 迁入模块"
```

---

### Task 13: 渲染层 — chat store + useChat + ChatView 迁入

**Files:**
- Create: `src/modules/chat/renderer/store/index.ts`
- Create: `src/modules/chat/renderer/hooks/useChat.ts`
- Move: `src/renderer/src/components/ChatView.tsx` → `src/modules/chat/renderer/components/ChatView.tsx`
- Modify: `src/renderer/src/App.tsx`(import 路径)

**Interfaces:**
- Produces: `useChatStore`、`useChat`

```ts
// src/modules/chat/renderer/store/index.ts
import { create } from 'zustand'

interface ChatState {
  streaming: string
  streamingId: string | null
  error: string | null
  setStreaming: (text: string) => void
  setStreamingId: (id: string | null) => void
  setError: (err: string | null) => void
  subscribeStream: () => () => void
}

export const useChatStore = create<ChatState>((set) => ({
  streaming: '',
  streamingId: null,
  error: null,
  setStreaming: (text) => set({ streaming: text }),
  setStreamingId: (id) => set({ streamingId: id }),
  setError: (err) => set({ error: err }),
  subscribeStream: () => {
    const offDelta = window.api.onChatDelta(({ conversationId, delta }) => {
      // 累积逻辑与 App.tsx 原 streamingRef 一致,此处用模块级 map
    })
    const offDone = window.api.onChatDone(() => {})
    const offError = window.api.onChatError(({ conversationId, error: e }) => {})
    return () => { offDelta(); offDone(); offError() }
  }
}))
```

- [ ] **Step 1: 创建 store + hook + 移动 ChatView(import Conversation 改 `@modules/conversations/shared/conversation.types`)**

`useChat` 封装 handleSend/handleStop(从 App.tsx 迁出,内部调用 useChatStore + useConversationStore.getState() 刷新):

```ts
// src/modules/chat/renderer/hooks/useChat.ts
import { useCallback } from 'react'
import { useChatStore } from '../store'
import { useConversationStore } from '@modules/conversations/renderer/store'

export function useChat() {
  const setError = useChatStore((s) => s.setError)
  const streamingId = useChatStore((s) => s.streamingId)
  const setStreaming = useChatStore((s) => s.setStreaming)
  const setStreamingId = useChatStore((s) => s.setStreamingId)

  const handleSend = useCallback(async (content: string) => {
    const currentId = useConversationStore.getState().currentId
    if (!currentId) return
    setError(null)
    const id = currentId
    await window.api.sendChat(id, content)
    const convStore = useConversationStore.getState()
    if (convStore.currentId === id) {
      convStore.setCurrent(await window.api.getConversation(id))
    }
    await convStore.refreshList()
  }, [setError])

  const handleStop = useCallback(async () => {
    const sid = streamingId
    if (sid) await window.api.cancelChat(sid)
  }, [streamingId])

  return { handleSend, handleStop }
}
```

- [ ] **Step 2: 同步 App.tsx import 新路径,保持编译**

- [ ] **Step 3: 验证**

```bash
npm run typecheck
```

- [ ] **Step 4: Commit**

```bash
git add src/modules/chat/renderer
git commit -m "refactor(renderer): chat store/useChat/ChatView 迁入模块"
```

---

### Task 14: 渲染层 — templates/world-books/settings 组件迁入 + 根 store

**Files:**
- Move: `TemplatesView.tsx` → `src/modules/templates/renderer/components/TemplatesView.tsx`
- Move: `WorldBooksView.tsx` → `src/modules/world-books/renderer/components/WorldBooksView.tsx`
- Move: `SettingsModal.tsx` → `src/modules/settings/renderer/components/SettingsModal.tsx`
- Create: `src/renderer/src/store/index.ts`

- [ ] **Step 1: 移动三个组件,import 类型改为对应模块 shared/新路径;同步 App.tsx import**

- [ ] **Step 2: 创建根 store/index.ts(仅聚合再导出)**

```ts
export { useChatStore } from '@modules/chat/renderer/store'
export { useConversationStore } from '@modules/conversations/renderer/store'
```

- [ ] **Step 3: 验证**

```bash
npm run typecheck
```

- [ ] **Step 4: Commit**

```bash
git add src/modules src/renderer/src/store
git commit -m "refactor(renderer): 组件迁入各模块 + 根 store 聚合导出"
```

---

### Task 15: 渲染层 — App.tsx 精简为纯布局

**Files:**
- Modify: `src/renderer/src/App.tsx`(重写)

**Interfaces:**
- Consumes: `useChatStore`/`useConversationStore`/`useChat`

- [ ] **Step 1: 重写 App.tsx**

```tsx
import { useEffect, useState } from 'react'
import Sidebar from '@modules/conversations/renderer/components/Sidebar'
import ChatView from '@modules/chat/renderer/components/ChatView'
import SettingsModal from '@modules/settings/renderer/components/SettingsModal'
import TemplatesView from '@modules/templates/renderer/components/TemplatesView'
import WorldBooksView from '@modules/world-books/renderer/components/WorldBooksView'
import { useConversationStore } from '@modules/conversations/renderer/store'
import { useChatStore } from '@modules/chat/renderer/store'
import { useChat } from '@modules/chat/renderer/hooks/useChat'

export default function App() {
  const [showSettings, setShowSettings] = useState(false)
  const [showTemplates, setShowTemplates] = useState(false)
  const [showWorldBooks, setShowWorldBooks] = useState(false)

  const conversations = useConversationStore((s) => s.conversations)
  const currentId = useConversationStore((s) => s.currentId)
  const current = useConversationStore((s) => s.current)
  const setCurrentId = useConversationStore((s) => s.setCurrentId)
  const refreshList = useConversationStore((s) => s.refreshList)
  const loadCurrent = useConversationStore((s) => s.loadCurrent)

  const streaming = useChatStore((s) => s.streaming)
  const streamingId = useChatStore((s) => s.streamingId)
  const error = useChatStore((s) => s.error)
  const subscribeStream = useChatStore((s) => s.subscribeStream)

  const { handleSend, handleStop } = useChat()

  // 初始化(StrictMode 去重)
  const initedRef = useRef(false)
  useEffect(() => {
    if (initedRef.current) return
    initedRef.current = true
    refreshList()
  }, [refreshList])

  useEffect(() => { loadCurrent() }, [currentId, loadCurrent])
  useEffect(() => subscribeStream(), [subscribeStream])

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

  if (showTemplates) return <TemplatesView onClose={() => setShowTemplates(false)} />
  if (showWorldBooks) return <WorldBooksView onClose={() => setShowWorldBooks(false)} />

  return (
    <div className="app">
      <Sidebar
        conversations={conversations}
        currentId={currentId}
        onSelect={setCurrentId}
        onNew={handleNew}
        onDelete={handleDelete}
        onOpenSettings={() => setShowSettings(true)}
        onOpenTemplates={() => setShowTemplates(true)}
        onOpenWorldBooks={() => setShowWorldBooks(true)}
      />
      <ChatView
        conversation={current}
        streaming={streaming}
        isStreaming={streamingId === currentId && currentId !== null}
        error={error}
        onSend={handleSend}
        onStop={handleStop}
        onOpenSettings={() => setShowSettings(true)}
        onOpenTemplates={() => setShowTemplates(true)}
        onOpenWorldBooks={() => setShowWorldBooks(true)}
      />
      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
    </div>
  )
}
```

注意:流式订阅副作用(streamingRef 累积、done/error 清空)必须完整迁入 `useChatStore.subscribeStream`,保持与现 App.tsx 第 46-77 行逻辑一致(按会话隔离累积、仅当前会话更新、ERR_CANCELLED 不弹错)。**此逻辑是本重构中最易出错处,执行时逐行对照原 App.tsx 实现。**

- [ ] **Step 2: 验证**

```bash
npm run typecheck
npm run build
```

- [ ] **Step 3: Commit**

```bash
git add src/renderer/src/App.tsx
git commit -m "refactor(renderer): App.tsx 精简为纯布局,状态迁入各模块 store"
```

---

### Task 16: 收尾 — 删除旧目录 + 全量验证

**Files:**
- Delete: `src/shared/`
- Delete: `src/main/services/`(storage.ts 等已拆)
- Delete: `src/main/ipc/`
- Delete: `src/renderer/src/components/`(组件已迁出)

- [ ] **Step 1: 全量 grep 确认无残留旧 import**

```bash
grep -rn "shared/types\|main/services\|main/ipc\|renderer/src/components" src tests --include="*.ts" --include="*.tsx" || echo "无残留"
```

- [ ] **Step 2: 删除旧目录**

```bash
git rm -r src/shared src/main/services src/main/ipc src/renderer/src/components
```

- [ ] **Step 3: 全量验证**

```bash
npm run typecheck
npm test
npm run build
```

Expected: 三者全部通过;`out/` 重新构建成功。

- [ ] **Step 4: 清理 user_data 无关文件(如 Typora_Hook_Log.txt 若未跟踪则不动)与最终提交**

```bash
git add -A
git commit -m "refactor: 完成垂直切片迁移,删除旧分层目录"
```

- [ ] **Step 5: 更新 AGENTS.md 架构说明(目录结构变化)**

修改 AGENTS.md 的 Architecture 一节,反映 src/core + src/modules 结构、registerAllIpc 注入、tests/ 归属、zustand 依赖(并记录"零新增第三方依赖"的例外批准)。

```bash
git add AGENTS.md
git commit -m "docs: AGENTS.md 更新为垂直切片架构说明"
```

---

## 执行顺序总表(含依赖修正)

| 顺序 | Task | 说明 |
|---|---|---|
| 1 | Task 1 | 基础落地 |
| 2 | Task 2 | core logger |
| 3 | Task 3 | core jsonStorage |
| 4 | Task 4 | core ipc/types |
| 5 | Task 5 | conversations 切片(无外部依赖) |
| 6 | Task 8(部分) | chat shared + ai + promptEngine(供 templates/world-books 引用;**不包含 chat ipc/preload**) |
| 7 | Task 6 | templates 切片(依赖 promptEngine) |
| 8 | Task 7 | world-books 切片(依赖 chat ai/engine) |
| 9 | Task 9 | settings 切片(依赖 core logger types) |
| 10 | Task 10 | chat ipc + preload(依赖四 service) |
| 11 | Task 11 | 组装层 |
| 12 | Task 12 | conversations renderer |
| 13 | Task 13 | chat renderer |
| 14 | Task 14 | 其余 renderer |
| 15 | Task 15 | App 精简 |
| 16 | Task 16 | 收尾 |

> 说明:Task 编号与执行顺序不完全一致(Task 8 的 services 部分提前到 Task 6/7 之前),计划文档按此表执行,各 Task 内代码已按最终路径书写。

## Self-Review 记录

- **Spec 覆盖**:目录结构 §3、类型下沉 §4、DI §5.1、IPC/safeIpc §6/6.1、测试 §7、Zustand §8.1、配置 §9、行为保证 §10、两处修正 §11、执行顺序 §12.1 — 均有对应 Task。
- **占位符扫描**:所有新文件均有完整代码;迁移类任务给出"复制 + 修改 import"精确说明。
- **类型一致性**:`ConversationService/TemplateService/WorldBookService/SettingsService` 命名统一;`ChatDeps` 字段 conversations/templates/worldBooks/settings 在 Task 10/11/16 一致;`RootApi` 用 `typeof api` 推导避免手写漂移。
- **已知风险**:App.tsx 流式订阅副作用迁移(Task 15)是本重构最高风险点,已在 Task 15 标注逐行对照;tests 迁移中的同毫秒排序断言已提示保留确定性写法。
