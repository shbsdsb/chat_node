# agent_node — AI Chat App

基于 Electron + React + TypeScript 的 AI 聊天桌面软件(主进程代理架构,OpenAI 兼容 API,提示词模板 + 世界书 + 开发日志)。

## Project

- 技术栈:Electron 43 / electron-vite 5 / React 19 + TypeScript / vitest 4 / openai SDK / zustand
- 入口:`src/main/index.ts`(主进程)、`src/preload/index.ts`(桥)、`src/renderer/src/App.tsx`(UI)
- 需求与设计文档:`命令.md`(用户维护的规范)、`docs/superpowers/specs/`、`docs/superpowers/plans/`

## Commands

- `npm run dev` — 开发模式(热更新)
- `npm run build` — 构建到 `out/`
- `npm run start` — 预览构建产物
- `npm test` — vitest 单元测试(全部在 `tests/**/*.test.ts`)
- `npm run typecheck` — 主进程(tsconfig.node.json)+ 渲染进程(tsconfig.web.json)

## Architecture(垂直切片)

项目按业务功能垂直切片组织:`src/core/`(纯基础设施,无业务)+ `src/modules/<name>/`(业务模块)+ 组装层。

- `src/core/storage/jsonStorage.service.ts` — 通用 JSON 读写原语:`readJsonFile/writeJsonFile/ensureDir/listJsonFiles/deleteFile/safePath`(safePath 校验 id 防路径穿越)
- `src/core/logger/` — `logger.service.ts`(5 级日志 + `initLogger/setLogConfig/getLogConfig/log/logBlock`)、`logger.types.ts`(`LogLevel/LogConfig/DEFAULT_LOG_CONFIG`)
- `src/core/ipc/` — `safeIpc.ts`(`typedIpcMain` 泛型封装,仅请求-响应通道)、`errorHandler.ts`(`toIpcError` ChatError → `{code,message}`)
- `src/modules/chat/` — `main/services/ai.service.ts`(`streamChat` + `ChatError`/`ChatErrorCode`)、`main/services/promptEngine.service.ts`(`buildMessages`/`validateTemplate`/`migrateTemplate`)、`main/ipc/chat.handler.ts`(`runChat` 四 service 注入 + `registerChatIpc`)、`preload/index.ts`(`chatApi`)、`renderer/`(ChatView、useChat hook、useChatStore)、`shared/chat.types.ts`
- `src/modules/conversations/` — `main/services/conversation.service.ts`(会话 CRUD + saveMessage)、`main/ipc/conversation.handler.ts`、`preload/index.ts`(`conversationsApi`)、`renderer/`(Sidebar、useConversationStore)、`shared/conversation.types.ts`(`Message/Conversation/ConversationSummary/ConversationsApi`)
- `src/modules/templates/` — `main/services/template.service.ts`(模板 CRUD + 读取时 migrateTemplate)、`main/ipc/template.handler.ts`(依赖注入 `{templates, settings}`)、`renderer/`(TemplatesView)、`shared/template.types.ts`
- `src/modules/world-books/` — `main/services/worldBookEngine.service.ts`(地址/触发/排除纯函数)、`main/services/worldBook.service.ts`(世界书 CRUD)、`main/ipc/worldBook.handler.ts`(依赖注入 `{worldBooks, settings}`)、`renderer/`(WorldBooksView)、`shared/worldBook.types.ts`
- `src/modules/settings/` — `main/services/settings.service.ts`(config.json + logConfig.json 读写)、`main/ipc/settings.handler.ts`、`renderer/`(SettingsModal)、`shared/settings.types.ts`(`AppConfig/DEFAULT_CONFIG/SettingsApi`)
- `src/main/registerAllIpc.ts` — 依赖注入唯一入口:`IpcDeps`(四 service + stream)注入各模块 `registerXxxIpc`;`src/main/index.ts` 组装 `createXxxService(dataDir)` 后调用
- `src/main/config.ts` — `getDataDir()`(数据根目录 `user_data/` 在应用目录内)
- `src/preload/index.ts` — 组合各模块 preload 为 `window.api`;导出 `RootApi` 类型 + `declare global Window.api`
- `src/renderer/src/store/index.ts` — 聚合导出各模块 Zustand store(独立 store,非切片)

## Conventions

- **主进程代理模式**:AI 调用、存储、模板拼接都在主进程;渲染进程只经 `window.api` 白名单调用 IPC;API Key 不注入渲染进程
- **零新增第三方依赖**:新依赖须先经用户确认(例外:zustand 已获用户批准引入)
- **类型**:类型下沉到各模块 `shared/`(跨模块引用用 `@modules/*` 别名);`core` 不得依赖模块;`Window.api` 类型声明在根 `src/preload/index.ts`(`RootApi`)
- **依赖注入**:任何模块 handler 不得自行 `import` 其他模块 service 实例,一律经 `IpcDeps` 注入
- **别名三处同步**:`@core`、`@modules` 在 electron.vite.config.ts / vitest.config.ts / 两个 tsconfig 的 paths 同步配置
- **日志**:所有日志走 `@core/logger/logger.service`;核心链路(前端↔后端、后端↔外部)用 `info`,本地磁盘读写用 `debug`;格式见 `命令.md`(时间戳/等级/方法或状态码/来源→目标,字段对齐);测试环境不调用 `initLogger`,日志自动静默;`apiInfo.accessDetails` 控制端点/model 是否输出、`apiInfo.prompt` 控制组合提示词 JSON 块是否输出
- **模板**:固定条目为 `chat_history` / `user_input` / `character_before` / `character_after` / `system_depth` / `user_depth` 共 6 个,`order` 必须恰好包含各一次(`validateTemplate` 强制),不可删改但可移动
- **世界书**:条目按 4 个地址(角色定义前/后、系统深度、用户深度)组织;`mode='constant'` 常驻插入,`mode='trigger'` 按触发关键词插入,排除关键词永远优先于触发;同地址按 `order` 升序(相等保持原顺序);强制激活:发送时无激活世界书则报错
- **测试**:vitest,全部在 `tests/**/*.test.ts`(按模块分子目录);import electron 的模块必须 `vi.mock('electron', ...)`(参考 `tests/chat/chat.handler.test.ts`);错误统一抛 `ChatError`
- **文案**:用户可见文案一律简体中文

## Notes

(留空,后续补充)
