# agent_node — AI Chat App

基于 Electron + React + TypeScript 的 AI 聊天桌面软件(主进程代理架构,OpenAI 兼容 API,提示词模板 + 世界书 + 开发日志)。

## Project

- 技术栈:Electron 43 / electron-vite 5 / React 19 + TypeScript / vitest 4 / openai SDK
- 入口:`src/main/index.ts`(主进程)、`src/preload/index.ts`(桥)、`src/renderer/src/App.tsx`(UI)
- 需求与设计文档:`命令.md`(用户维护的规范)、`docs/superpowers/specs/`、`docs/superpowers/plans/`

## Commands

- `npm run dev` — 开发模式(热更新)
- `npm run build` — 构建到 `out/`
- `npm run start` — 预览构建产物
- `npm test` — vitest 单元测试(全部在 `src/**/*.test.ts`)
- `npm run typecheck` — 主进程(tsconfig.node.json)+ 渲染进程(tsconfig.web.json)

## Architecture

- `src/main/services/ai.ts` — `streamChat` 流式调用 OpenAI 兼容 API;导出 `ChatError` 与 `ChatErrorCode`(统一错误类型)
- `src/main/services/storage.ts` — JSON 文件存储:会话 `user_data/conversations/`、模板 `user_data/templates/`、世界书 `user_data/worldbooks/`、配置 `user_data/config.json`、日志配置 `user_data/logConfig.json`、日志 `user_data/logs/main.log`;导出 `Storage` 接口与 `DEFAULT_CONFIG`(数据根目录 `user_data/` 在应用目录内,见 `config.ts`)
- `src/main/services/promptEngine.ts` — 纯函数:`buildMessages(template, history, userInput, worldBook?)` 按 order 拼接 messages(四个世界书地址条目处展开命中条目,role 由地址决定);`validateTemplate` 校验 6 个固定条目各恰一次;`migrateTemplate` 旧模板缺失固定条目时按 `DEFAULT_FIXED_ORDER` 补到末尾
- `src/main/services/worldBookEngine.ts` — 纯函数:`ADDRESS_ROLE`(地址→role:character_before/after→user、system_depth→system、user_depth→user)、`parseKeywords`(英文逗号分隔→小写数组)、`shouldInsert`(常驻恒真;触发=含触发词且不含排除词)、`collectEntries`(按地址过滤+按 order 稳定排序)、`validateWorldBook`
- `src/main/services/logger.ts` — 5 级日志 debug/info/warn/error/fatal;`initLogger(dataDir)` 后生效,未初始化时 `log()` 完全静默;异步读取 `logConfig.json`(缺失则落盘默认);`setLogConfig`/`getLogConfig`;`logBlock` 输出无前缀多行块;颜色仅作用 console 内容(ANSI_COLORS:brightCyan/green/yellow/cyan/red),写盘为纯文本
- `src/main/ipc/` — `chat.ts` 的 `runChat`(加载激活模板 + 激活世界书 → buildMessages → streamChat → 落盘);`templates.ts` 模板 CRUD/激活;`worldbooks.ts` 世界书 CRUD/激活;`settings.ts` 日志配置读写;`registerIpcHandlers` 统一注册
- `src/preload/index.ts` — contextBridge 暴露 `window.api`(类型在 `src/shared/types.ts` 的 `Api` 接口,含 `declare global`)

## Conventions

- **主进程代理模式**:AI 调用、存储、模板拼接都在主进程;渲染进程只经 `window.api` 白名单调用 IPC;API Key 不注入渲染进程
- **零新增第三方依赖**:新依赖须先经用户确认
- **类型**:跨进程类型统一放 `src/shared/types.ts`;`storage.ts` 有本地 `AppConfig`/`Message`/`Conversation` 副本(历史如此,勿合并)
- **日志**:所有日志走 `logger.ts`;核心链路(前端↔后端、后端↔外部)用 `info`,本地磁盘读写用 `debug`;格式见 `命令.md`(时间戳/等级/方法或状态码/来源→目标,字段对齐);测试环境不调用 `initLogger`,日志自动静默;`apiInfo.accessDetails` 控制端点/model 是否输出、`apiInfo.prompt` 控制组合提示词 JSON 块是否输出
- **模板**:固定条目为 `chat_history` / `user_input` / `character_before` / `character_after` / `system_depth` / `user_depth` 共 6 个,`order` 必须恰好包含各一次(`validateTemplate` 强制),不可删改但可移动
- **世界书**:条目按 4 个地址(角色定义前/后、系统深度、用户深度)组织;`mode='constant'` 常驻插入,`mode='trigger'` 按触发关键词插入,排除关键词永远优先于触发;同地址按 `order` 升序(相等保持原顺序);强制激活:发送时无激活世界书则报错
- **测试**:vitest;import electron 的模块必须 `vi.mock('electron', ...)`(参考 `chat.test.ts`);错误统一抛 `ChatError`
- **文案**:用户可见文案一律简体中文

## Notes

(留空,后续补充)
