# AI 聊天软件(骨架)设计文档

- 日期:2026-08-11
- 技术栈:Electron + Node.js + React + TypeScript + electron-vite
- 状态:已获用户批准

## 1. 目标

从零搭建一个 Electron AI 聊天桌面软件的项目骨架,实现最小可用闭环:**配置 OpenAI 兼容 API → 创建会话 → 发送消息 → 流式接收 AI 回复 → 会话历史持久化**。本阶段聚焦骨架与核心链路,UI 从简,为后续功能扩展留好边界。

## 2. 关键决策(已与用户确认)

| 决策点 | 选择 | 理由 |
|---|---|---|
| AI 接入 | OpenAI 兼容 API | 通过 `baseURL + apiKey` 可接入 OpenAI、DeepSeek、通义、Kimi、本地 Ollama/vLLM 等任意兼容服务 |
| 前端 | React + TypeScript | 生态最大,聊天 UI 开发效率高 |
| 持久化 | JSON 文件 | 零依赖、实现简单,适合骨架阶段;存于 Electron `userData` 目录 |
| 构建工具 | electron-vite | 主进程/预加载/渲染三端一体构建,React+TS 支持成熟,热更新好 |

## 3. 进程架构

采用**主进程代理**模式:AI API 调用与 JSON 存储全部在主进程,渲染进程经 preload 的 `contextBridge` 暴露的 IPC 桥调用。理由:

- API Key 不出主进程,天然安全;
- 渲染进程无需 Node 能力,符合 Electron 安全最佳实践(`contextIsolation: true`,无 `nodeIntegration`);
- 后续导出、搜索、多模型管理等能力都在主进程扩展,边界清晰。

备选方案对比(均已否决):渲染进程直连 API(Key 暴露、受 CSP 限制、安全差);独立 Node 服务(Electron 只做壳,骨架阶段过度设计)。

## 4. 目录结构

```
agent_node/
├─ src/
│  ├─ main/                  # 主进程 (TypeScript)
│  │  ├─ index.ts            # 窗口创建、生命周期、安全策略
│  │  ├─ ipc/                # IPC handler 注册(按域拆分)
│  │  ├─ services/
│  │  │  ├─ ai.ts            # OpenAI 兼容 API 调用(流式)
│  │  │  └─ storage.ts       # JSON 文件读写(会话/消息/配置)
│  │  └─ config.ts           # userData 路径解析
│  ├─ preload/
│  │  └─ index.ts            # contextBridge 暴露 window.api
│  └─ renderer/              # React + TS 聊天界面
│     ├─ src/
│     │  ├─ App.tsx
│     │  ├─ components/      # ChatView / Sidebar / Settings
│     │  ├─ api.ts           # 封装 window.api 调用
│     │  └─ styles/
│     └─ index.html
├─ package.json
├─ electron.vite.config.ts
├─ tsconfig.json / tsconfig.node.json / tsconfig.web.json
```

## 5. 组件与接口

### 5.1 主进程 services(单一职责,可独立测试)

**`ai.ts`** — 基于 `openai` npm 包,`baseURL` 可指向任意 OpenAI 兼容服务。
- `chat(messages, onDelta, signal)` — 流式调用 `/chat/completions`,逐块回调增量文本;支持取消(AbortController)。

**`storage.ts`** — JSON 文件读写。
- 会话存储:`userData/conversations/<id>.json`,每个文件含 `{ id, title, createdAt, updatedAt, messages: [...] }`;
- 配置存储:`userData/config.json`,含 `{ apiKey, baseUrl, model }`;
- 提供 `listConversations / createConversation / getConversation / deleteConversation / saveMessage / loadConfig / saveConfig`。

### 5.2 IPC 通道(preload 以 `window.api` 暴露)

| 通道 | 方向 | 说明 |
|---|---|---|
| `conversations:list` / `:create` / `:delete` | renderer → main | 会话 CRUD |
| `conversations:get` | renderer → main | 读取某会话消息 |
| `chat:send` | renderer → main | 发起聊天,主进程流式调 API |
| `chat:onDelta` / `chat:onDone` / `chat:onError` | main → renderer | 流式推送增量 / 完成 / 错误 |
| `settings:get` / `settings:set` | renderer → main | 读取/保存配置 |

### 5.3 渲染进程 UI(骨架最小集)

- `Sidebar`:会话列表 + 新建/删除会话;
- `ChatView`:消息流(用户/AI 气泡,流式增量渲染)+ 输入框(发送、取消);
- `Settings` 弹窗:API Key / Base URL / 模型名(经主进程存储,不在前端暴露日志)。

## 6. 数据流

```
Renderer 输入消息 ──ipc:chat:send──▶ Main: ai.chat() ──▶ OpenAI 兼容 API(stream)
                                              │
                      逐块 ──ipc:chat:onDelta──▶ Renderer 流式渲染(打字机效果)
                                              ▼
                        完成后 storage.saveMessage(写入会话 JSON)
```

消息持久化时机:AI 回复流式结束后,将「用户消息 + 完整 AI 回复」一并写入会话文件。

## 7. 错误处理

- API 调用失败(网络 / 401 / 限流 / 超时)→ 主进程捕获并映射为结构化错误 `{ code, message }`,经 `chat:onError` 推给 UI 提示,不崩溃主进程;
- 存储读写失败 → IPC 返回错误码,渲染进程提示,数据不静默丢失;
- API Key 未配置 → 发送时主进程返回 `ERR_NO_CONFIG`,UI 引导打开设置。

## 8. 安全

- `contextIsolation: true`、`nodeIntegration: false`、`sandbox` 按 Electron 默认;
- 渲染进程仅能访问 `window.api` 白名单方法;
- API Key 只存在于主进程内存与 `userData/config.json`,不注入渲染进程 DOM。

## 9. 测试

- vitest 单元测试:`storage.ts`(临时目录读写、CRUD)、`ai.ts`(mock OpenAI 客户端,验证消息组装与流式回调);
- 冒烟:`npm run dev` 启动,验证窗口、IPC 链路、发送消息与流式渲染;
- 骨架阶段不做 e2e 测试,UI 以手动冒烟为准。

## 10. 非目标(骨架阶段不做)

- Markdown 渲染 / 代码高亮(后续可加);
- 多模型切换、上下文管理、token 统计;
- 会话搜索、导入导出;
- 打包分发(electron-builder 配置)。

## 11. 里程碑(对应实施计划)

1. 初始化 electron-vite 项目与工程配置;
2. 主进程 services(ai / storage)+ 单元测试;
3. IPC 层 + preload 桥;
4. 渲染进程 UI(侧栏 / 聊天 / 设置)+ IPC 接线;
5. 端到端冒烟验证。
