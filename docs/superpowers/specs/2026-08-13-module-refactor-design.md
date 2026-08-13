# 模块化重构(垂直切片)设计文档

- 日期:2026-08-13
- 状态:已获用户认可(2026-08-13)
- 依据:用户维护的 `命令.md`(项目文件夹结构重构说明)

## 1. 背景与目标

当前项目为分层架构(`src/main/services/` + `src/main/ipc/` + `src/preload/` + `src/renderer/src/components/`),功能代码按技术层次组织。用户希望迁移为**垂直切片(模块化)**结构:每个业务功能(聊天/会话/模板/世界书/设置)自成一个 `modules/<name>/` 垂直切片,包含该功能的 main / preload / renderer / shared 全部代码;通用基础设施下沉到 `core/`。

目标:

1. 功能开发更快:相关代码集中,减少文件间跳转。
2. 业务逻辑清晰:代码直接对应业务用例。
3. 减少合并冲突:不同切片并行开发冲突少。
4. 灵活性强:简单用例可绕过复杂层。
5. 适合复杂业务:业务关系变复杂时垂直切片更清晰。

## 2. 用户拍板的关键决策

| 决策点 | 结论 |
|---|---|
| 意图 | 先做设计评审与迁移计划,认可后一次性迁移 |
| 状态管理 | **引入 Zustand**(用户明确批准,是对"零新增第三方依赖"铁律的例外) |
| `src/shared/` 去留 | **完全下沉**:类型进入各模块 `shared/`;全局共享类型另行归置 |
| 测试归属 | **根目录 `tests/`**,按模块分子目录 |
| 迁移节奏 | **一次性大迁移**(最终态统一修 import/配置) |
| storage 处理 | **拆分**:通用 JSON 读写进 `core/storage`,业务 CRUD 进各模块 service |
| 渲染层深度 | **完整重构**:App.tsx 状态迁入各模块 Zustand store + `useChat` hook |

## 3. 目标目录结构

```
src/
├── core/                              # 纯基础设施,无业务
│   ├── storage/jsonStorage.service.ts # 通用 JSON 读写(readJsonFile/writeJsonFile/ensureDir/listJsonFiles/deleteFile)
│   ├── logger/
│   │   ├── logger.service.ts          # 5 级日志(现 logger.ts 迁入)
│   │   └── logger.types.ts            # LogLevel / LogConfig(原 src/shared 迁入)
│   ├── ipc/
│   │   ├── safeIpc.ts                 # typedIpcMain.handle 泛型封装(通道名+参数+返回值类型化)
│   │   └── errorHandler.ts            # ChatError → IPC 错误结构 统一转换
│   └── types/global.d.ts              # 与业务无关的全局类型占位(基本为空壳)
├── modules/
│   ├── chat/
│   │   ├── main/
│   │   │   ├── services/
│   │   │   │   ├── ai.service.ts          # streamChat(原 ai.ts)
│   │   │   │   └── promptEngine.service.ts# buildMessages + 模板校验/迁移
│   │   │   └── ipc/
│   │   │       ├── chat.channels.ts       # 通道常量(chat:send/cancel/delta/done/error)
│   │   │       └── chat.handler.ts        # registerChatIpc()
│   │   ├── preload/index.ts               # chatApi 对象
│   │   ├── renderer/
│   │   │   ├── components/ChatView.tsx
│   │   │   ├── hooks/useChat.ts           # 发送/停止逻辑
│   │   │   └── store/index.ts             # useChatStore(Zustand)
│   │   └── shared/chat.types.ts           # ChatDeltaPayload/ChatDonePayload/ChatErrorPayload/ChatApi
│   ├── conversations/
│   │   ├── main/
│   │   │   ├── services/conversation.service.ts  # 会话 CRUD(原 storage 中业务部分)
│   │   │   └── ipc/conversation.channels.ts + conversation.handler.ts
│   │   ├── preload/index.ts               # conversationsApi
│   │   ├── renderer/
│   │   │   ├── components/Sidebar.tsx
│   │   │   └── store/index.ts             # useConversationStore(Zustand)
│   │   └── shared/conversation.types.ts   # Message/Conversation/ConversationSummary/ConversationsApi
│   ├── templates/
│   │   ├── main/
│   │   │   ├── services/template.service.ts    # 模板 CRUD + 激活(原 storage 中业务部分)
│   │   │   └── ipc/template.channels.ts + template.handler.ts
│   │   ├── preload/index.ts               # templatesApi
│   │   ├── renderer/components/TemplatesView.tsx
│   │   └── shared/template.types.ts       # PromptRole/PromptEntry/PromptTemplate/PromptTemplateSummary/FixedEntryId/TemplatesApi
│   ├── world-books/
│   │   ├── main/
│   │   │   ├── services/
│   │   │   │   ├── worldBookEngine.service.ts   # 地址/触发/排除纯函数
│   │   │   │   └── worldBook.service.ts         # 世界书 CRUD + 激活(原 storage 中业务部分)
│   │   │   └── ipc/worldBook.channels.ts + worldBook.handler.ts
│   │   ├── preload/index.ts               # worldBooksApi
│   │   ├── renderer/components/WorldBooksView.tsx
│   │   └── shared/worldBook.types.ts      # WorldBookAddress/WorldBookEntry/WorldBook/WorldBookSummary/WorldBooksApi
│   └── settings/
│       ├── main/
│       │   ├── services/settings.service.ts     # config.json + logConfig.json 读写(原 storage 中业务部分 + settings.ts)
│       │   └── ipc/settings.channels.ts + settings.handler.ts
│       ├── preload/index.ts               # settingsApi
│       ├── renderer/components/SettingsModal.tsx
│       └── shared/settings.types.ts       # AppConfig/SettingsApi
├── main/
│   ├── index.ts                           # 创建窗口 + 组装 services + 调用 registerAllIpc
│   ├── registerAllIpc.ts                  # 聚合各模块 registerXxxIpc(独立文件便于测试注入)
│   └── config.ts                          # getDataDir(user_data/)
├── preload/
│   └── index.ts                           # 导入各模块 preload → 组合 window.api + RootApi 类型 + declare global
└── renderer/src/
    ├── index.html
    ├── main.tsx
    ├── App.tsx                            # 根布局(仅 Layout + Tab 切换)
    ├── styles.css
    ├── env.d.ts
    └── store/index.ts                     # 组合各模块 store(zustand)

tests/                                     # 根目录测试(见 §7)
```

## 4. 类型组织(完全下沉)

| 原 `src/shared/types.ts` 中的类型 | 新归属 |
|---|---|
| `Message`/`Conversation`/`ConversationSummary` | `conversations/shared/conversation.types.ts` |
| `AppConfig` | `settings/shared/settings.types.ts` |
| `ChatDeltaPayload`/`ChatDonePayload`/`ChatErrorPayload` | `chat/shared/chat.types.ts` |
| `WorldBookAddress`/`WorldBookEntry`/`WorldBook`/`WorldBookSummary` | `world-books/shared/worldBook.types.ts` |
| `PromptRole`/`PromptEntry`/`PromptTemplate`/`PromptTemplateSummary`/`FixedEntryId` | `templates/shared/template.types.ts` |
| `LogLevel`/`LogConfig` | `core/logger/logger.types.ts`(core 基础设施自带类型,settings 模块引用) |
| `Api` 接口 + `declare global Window.api` | 拆成各模块 `XxxApi` 接口(定义在各模块 shared/);根 `preload/index.ts` 组合出 `RootApi` 并声明 `Window.api` |

**模块间类型依赖方向**:chat → conversations / templates / world-books;settings → core。模块间可互相引用类型(垂直切片允许)。

**删除 `src/shared/` 目录**,`@shared` 别名不配置(对 命令.md 标注⑥的矛盾修正)。

## 5. 依赖注入改造(替代 `Storage` 大接口)

删除 `createStorage`/`Storage`/`DEFAULT_CONFIG` 大接口,改为各模块 service 工厂函数,由 `src/main/index.ts` 组装后注入 handler:

```ts
// src/main/index.ts(示意)
const conversationService = createConversationService(dataDir)
const templateService = createTemplateService(dataDir)
const worldBookService = createWorldBookService(dataDir)
const settingsService = createSettingsService(dataDir)
registerAllIpc({
  conversationService,
  templateService,
  worldBookService,
  settingsService,
  stream: streamChat
})
```

- `chat.handler.ts` 的 `ChatDeps` 变为 `{ conversationService, templateService, worldBookService, stream }`:加载激活模板/世界书、保存消息都在 chat handler 内组合(测试注入方式保留)。
- 各模块 service 使用 `core/storage/jsonStorage.service.ts` 的通用 JSON 读写原语,`DEFAULT_CONFIG` 移入 `settings.service.ts`。
- `core/storage/jsonStorage.service.ts` 导出:`readJsonFile<T>`、`writeJsonFile<T>`、`ensureDir`、`listJsonFiles`、`deleteFile` 等纯工具。

### 5.1 registerAllIpc 依赖注入闭环

`src/main/registerAllIpc.ts` 是**依赖注入的唯一入口**,签名如下(直接注册即可,无需高阶"返回注册函数"形式——依赖已由参数注入,调用一次即完成注册,测试注入 fake deps 即可验证):

```ts
// src/main/registerAllIpc.ts
export interface IpcDeps {
  conversationService: ConversationService
  templateService: TemplateService
  worldBookService: WorldBookService
  settingsService: SettingsService
  stream: typeof streamChat
}

export function registerAllIpc(deps: IpcDeps): void {
  registerConversationIpc(deps.conversationService)
  registerTemplatesIpc(deps.templateService)
  registerWorldBooksIpc(deps.worldBookService)
  registerSettingsIpc(deps.settingsService)
  registerChatIpc({ ...deps, stream: deps.stream })
}
```

- `src/main/index.ts` 只做组装:`createXxxService(dataDir)` → `registerAllIpc(deps)`,不接触任何通道名。
- 任何模块 handler 不得自行 `import` 其他模块的 service 实例,一律经 `IpcDeps` 注入,保证可测试性与单向依赖。

## 6. IPC 与 preload

- **通道名保持不变**(`conversations:list/create/get/delete`、`templates:*`、`worldbooks:*`、`settings:*`、`logConfig:*`、`chat:send/cancel/delta/done/error`),常量收敛到各模块 `*.channels.ts`。
- 各模块 `preload/index.ts` 导出 `xxxApi` 对象(类型 `XxxApi`),根 preload 组合 `{ ...conversationsApi, ...templatesApi, ...worldBooksApi, ...settingsApi, ...chatApi }` 后 `contextBridge.exposeInMainWorld('api', ...)`。
- **对渲染进程 `window.api` 表面零变化**(现有组件无需改调用方式)。
- `core/ipc/safeIpc.ts` 提供 `typedIpcMain.handle<Ch extends string, Args, Res>(channel, handler)` 泛型封装;`errorHandler.ts` 统一把 `ChatError` 转为 `{ code, message }` 结构(现有 `chat:error` 事件 payload 结构不变)。

### 6.1 safeIpc 的边界(请求-响应 vs 事件推送)

`safeIpc` 只封装 **请求-响应** 通道(`ipcMain.handle`):`conversations:*`、`templates:*`、`worldbooks:*`、`settings:*`、`logConfig:*`、`chat:send`、`chat:cancel`。

**`chat:delta` / `chat:done` / `chat:error` 是主进程 → 渲染进程的单向事件推送,必须经 `webContents.send` 发送,不经过 `safeIpc`**(与现状 `chat.ts` 中 `wc.send(...)` 一致)。约束:

- `chat.handler.ts` 从 `event.sender` 取得 `WebContents`,在 `streamChat` 的 delta 回调与成功/失败分支中 `wc.send('chat:delta'/'chat:done'/'chat:error', payload)`;
- `safeIpc` 与 `errorHandler` 不得拦截或改写这三个事件通道;
- 事件 payload 结构保持现状(`ChatDeltaPayload`/`ChatDonePayload`/`ChatErrorPayload` 不变)。

## 7. 测试组织(根目录 `tests/`)

```
tests/core/logger.test.ts
tests/core/jsonStorage.test.ts
tests/chat/ai.test.ts
tests/chat/promptEngine.test.ts
tests/chat/chat.handler.test.ts
tests/templates/template.service.test.ts
tests/templates/template.handler.test.ts
tests/world-books/worldBookEngine.test.ts
tests/world-books/worldBook.handler.test.ts
tests/conversations/conversation.service.test.ts
tests/conversations/conversation.handler.test.ts
tests/settings/settings.service.test.ts
```

- 现有 8 个测试文件按上述映射迁移:
  - `ai.test.ts` → `tests/chat/ai.test.ts`
  - `promptEngine.test.ts` → `tests/chat/promptEngine.test.ts`
  - `chat.test.ts` → `tests/chat/chat.handler.test.ts`
  - `worldBookEngine.test.ts` → `tests/world-books/worldBookEngine.test.ts`
  - `worldbooks.test.ts` → `tests/world-books/worldBook.handler.test.ts`
  - `templates.test.ts` → `tests/templates/template.handler.test.ts`
  - `logger.test.ts` → `tests/core/logger.test.ts`
  - `register.test.ts` → `tests/main/register.test.ts`(测 `registerAllIpc` 聚合注册)
- `storage.test.ts` 拆分:通用 JSON 读写 → `tests/core/jsonStorage.test.ts`;各 service 业务测试 → 各模块。
- vitest `include` 改为 `tests/**/*.test.ts`;`environment: 'node'` 保持。

## 8. 渲染层完整重构

### 8.1 Zustand 模式:独立 Store(非切片 Store)

- 每个模块一个**独立** `create<State>()(...)` store(`useChatStore`、`useConversationStore`),互不合并状态;
- 根 `renderer/src/store/index.ts` **仅聚合再导出**(`export { useChatStore } from '@modules/chat/renderer/store'` 等),**不使用** zustand `combine`/slice 中间件合并状态——避免单根 store 的隐式切片耦合,保持模块独立可测试;
- 跨模块状态联动(如发送完成后刷新会话列表):在 `useChat` 中调用 `useConversationStore.getState().refreshList()`(zustand 允许在 React 外调用 store 方法),依赖方向与 §4 一致(chat → conversations)。

- `useChatStore`(chat 模块, Zustand):`streaming`/`streamingId`/`error` 状态 + 流式订阅副作用(从 App.tsx 迁出)。
- `useConversationStore`(conversations 模块, Zustand):`conversations`/`currentId`/`current` + CRUD actions(从 App.tsx 迁出)。
- `useChat` hook(chat 模块):`handleSend`/`handleStop` 逻辑(从 App.tsx 迁出)。
- `App.tsx`:只剩布局 + Tab 切换 + 弹窗开关(弹窗状态可留 App 本地 state)。

## 9. 配置变更

- `package.json`:新增依赖 **zustand**(用户已批准)。
- `electron.vite.config.ts`:`resolve.alias` 配 `@core → src/core`、`@modules → src/modules`(不配 @shared)。
- **`vitest.config.ts`:`resolve.alias` 必须同步配 `@core`、`@modules`**(vitest 使用独立 vite 配置,不继承 electron.vite.config.ts;否则测试中 `import '@core/...'`/`import '@modules/...'` 直接 `Cannot find module`)。同时 `include` 改为 `tests/**/*.test.ts`。
- `tsconfig.node.json`:include 改为 `src/core/**`、`src/modules/**/main`、`src/modules/**/preload`、`src/main/**`、`src/preload/**`、`tests/**` + `paths`。
- `tsconfig.web.json`:include 改为 `src/renderer/**`、`src/modules/**/renderer`、`src/modules/**/shared`、`src/preload/**`(取 Window.api 声明)+ `paths`。

**别名三处同步**(electron.vite.config.ts / vitest.config.ts / tsconfig.node.json + tsconfig.web.json 的 paths),任何一处改动须同步其余,避免"构建通过但测试/类型检查报错"。

## 10. 行为保证

纯结构重构 + 状态管理重构,功能行为不变:

- IPC 通道名、`window.api` 方法名与签名不变;
- `user_data/` 数据格式(会话/模板/世界书/配置/日志 JSON)不变;
- 模板 6 固定条目、世界书 4 地址/触发/排除逻辑不变;
- 日志格式与 5 级日志、`logConfig` 不变;
- 错误统一抛 `ChatError` 的约定不变。

## 11. 对 命令.md 的两处修正(已获用户认可)

1. **`@shared` 别名取消**:`src/shared/` 删除后该别名无指向;`@shared` 不配置。
2. **`src/core/types/global.d.ts` 基本为空壳**:`Window.api` 声明必须放在组合各模块类型的根 `preload/index.ts`(core 不能依赖模块,否则破坏"core 无业务"边界)。

## 12. 风险与缓解

| 风险 | 缓解 |
|---|---|
| 一次性大迁移改动面大 | 见 §12.1 迁移执行顺序:先落地别名与依赖,再逐模块迁移;每完成一个模块立即 `npm run typecheck` + `npm test` 收敛,最终统一提交 |
| `Window.api` 类型拆解破坏渲染层类型 | 根 preload 组合出 `RootApi` 并 `declare global`,保持渲染层 `window.api` 类型完整 |
| `storage.test.ts` 拆分遗漏用例 | 逐条对照现有测试断言,保证覆盖读/写/排序/默认配置等场景 |
| Zustand 引入依赖失败(网络受限) | 若 `npm install` 受阻,单独与用户确认离线安装方式 |
| 别名三处不同步导致"构建过、测试挂" | 以 §9 的"别名三处同步"约束执行,迁移第一步先配齐并验证 |

### 12.1 迁移执行顺序(别名先行,避免中途 typecheck 持续报错)

1. **基础落地**:安装 zustand;三处配置(`electron.vite.config.ts` / `vitest.config.ts` / 两个 tsconfig)配齐 `@core`、`@modules` 别名与 include;建立 `src/core/`、`src/modules/` 骨架。
2. **core 层**:迁移 `logger`(含 `logger.types.ts`)、新建 `jsonStorage.service.ts`、`safeIpc.ts`、`errorHandler.ts`、`global.d.ts`;同步迁移 `logger.test.ts`、拆分 `jsonStorage.test.ts` → `npm run typecheck` + `npm test` 绿。
3. **逐模块迁移**(每模块内按 shared 类型 → main/services → ipc → preload → renderer 顺序,完成后立即 typecheck + test 收敛):
   `conversations` → `templates` → `world-books` → `settings` → `chat`(chat 依赖前四者的 service)。
4. **组装层**:`src/main/registerAllIpc.ts` + `src/main/index.ts`、根 `src/preload/index.ts`(组合 `RootApi` + `declare global`)。
5. **渲染层重构**:各模块 renderer store/hooks/组件迁移 → 根 `store/index.ts`、`App.tsx` 精简。
6. **收尾**:删除 `src/shared/`、`src/main/services/`、`src/main/ipc/` 旧目录;全量 `npm run typecheck` + `npm test` + `npm run build` 验证,统一提交。
