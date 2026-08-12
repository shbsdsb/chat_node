# AI Chat App

基于 Electron + React + TypeScript 的 AI 聊天桌面软件。

## 功能

- 会话管理:新建 / 切换 / 删除对话
- 流式聊天:OpenAI 兼容 API,回复打字机效果,可中途停止
- 提示词模板:独立全屏页管理有序条目(role + 内容),`chat_history` / `user_input` 两个固定占位符,发送时按激活模板拼接
- 设置面板:API Key / Base URL / 模型,配置保存在主进程
- 本地持久化:会话、模板与配置以 JSON 存储在系统 userData 目录
- 开发日志:主进程日志实时输出到启动终端,并写入 `user_data/logs/main.log`(数据根目录 `user_data/` 位于应用目录内);格式 `[时间戳] [等级] [方法/状态码] [来源] -> [目标] [详情]`——请求方向(前端→后端/后端→外部/后端→本地)显示 HTTP 方法 GET/POST/PUT/DELETE,响应方向(外部→后端/本地→后端/后端→前端)显示状态码 200/404/500,字段 6 字符对齐;核心链路(前端↔后端、后端↔外部)为 `info`,本地磁盘读写为 `debug`;来源/目标用「前端/后端/外部/本地」

## 技术架构

主进程代理模式:AI 调用、数据存储与提示词拼接都在主进程,渲染进程通过 preload 暴露的 `window.api` 白名单调用 IPC,不接触 Node API 与 API Key。

## 快速开始

```bash
npm install
npm run dev
```

首次使用点击「⚙ 设置」,填写 OpenAI 兼容服务的 API Key、Base URL 与模型名,例如:

| 服务 | Base URL | 模型示例 |
|---|---|---|
| OpenAI | https://api.openai.com/v1 | gpt-4o-mini |
| DeepSeek | https://api.deepseek.com/v1 | deepseek-chat |
| Ollama(本地) | http://localhost:11434/v1 | llama3 |

### 提示词模板

1. 点击侧栏「📋 模板」打开模板页;
2. 「+ 新建模板」创建预设,右栏编辑条目:每条目有 `role`(system/user/assistant)与文本内容,可添加 / 删除 / 上移 / 下移,修改即时保存;
3. `chat_history`(自动替换为对话历史)与 `user_input`(自动替换为本次输入)是两个固定条目,不可删除、不可改内容,但可移动位置;
4. 左侧「设为激活」选中生效模板;发送消息时按模板条目顺序拼接成 messages 发给 AI。

未激活模板或模板为空时,发送会被拒绝并提示先到模板页配置。

## 脚本

| 命令 | 说明 |
|---|---|
| `npm run dev` | 开发模式(热更新) |
| `npm run build` | 构建产物到 `out/` |
| `npm run start` | 预览构建产物 |
| `npm test` | 运行 vitest 单元测试 |
| `npm run typecheck` | 主进程与渲染进程类型检查 |

## 目录结构

```
src/
├─ main/          # 主进程
│  ├─ index.ts    # 窗口创建、生命周期、日志初始化
│  ├─ ipc/        # IPC handler(conversations / settings / chat / templates)
│  └─ services/   # ai(流式调用) storage(JSON 存储) promptEngine(模板拼接) logger(日志)
├─ preload/       # contextBridge 桥与 window.api 类型声明
├─ renderer/      # React 界面(App / Sidebar / ChatView / SettingsModal / TemplatesView)
└─ shared/        # 跨进程共享类型与 window.api 接口声明
```

## 已知限制(骨架阶段)

- 不支持 Markdown 渲染 / 代码高亮
- 模板:不支持变量宏({{user}} 等)、模板导入导出、按会话绑定模板、上下文长度截断
- 不支持多模型切换、会话搜索、导入导出
- 未配置打包分发(electron-builder)
