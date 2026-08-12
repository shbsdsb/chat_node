# 世界书(World Book)设计文档

- 日期:2026-08-12
- 技术栈:Electron + Node.js + React + TypeScript + electron-vite
- 状态:已获用户批准(分节确认:架构与数据模型 / 触发判定与拼接 / 存储 IPC 日志 / UI 与测试)
- 关联:基于 `命令.md`(世界书定义/地址/触发/排除机制 + 配套开发)与模板设计 `2026-08-12-prompt-template-design.md`

## 1. 目标

在现有模板/预设系统基础上新增**世界书(World Book / world info)**能力:一个动态响应的外部知识库,存储世界信息的条目类工具。发送消息时,主进程按「地址 → 触发/排除判定 → 顺序排序」把命中的世界书条目展开到模板中对应的地址固定条目处,与 `chat_history` 占位符机制同源。同时新增独立的日志配置文件(5 级 Level + api info 开关)。

## 2. 需求要点(已与用户确认)

| 决策点 | 选择 | 理由 |
|---|---|---|
| 世界书作用域 | 全局多套 + 激活切换(同模板模式) | 与现有 activeTemplateId 模式一致,可多场景切换 |
| 无激活世界书 | **强制激活**:发送被拒,返回 `ERR_NO_WORLD_BOOK` | 用户明确选择 |
| 条目 role | 由地址决定,条目不存 role | 命令.md 表述;角色定义前/后 → user,系统深度 → system,用户深度 → user |
| 触发匹配对象 | 仅匹配本次 user input | 命令.md「当 user input 中含有触发关键词时」 |
| 常驻 vs 排除 | 常驻不受排除影响 | 命令.md「常驻模式:无视任何条件」;排除仅拦截触发条目 |
| 关键词匹配 | 子串包含、忽略大小写,英文逗号分隔 | 用户确认 |
| 条目名称 | 带 name 字段 | 便于列表识别 |
| 顺序变量 | 数字,同地址小到大;相等按条目自身顺序(稳定排序) | 用户确认 |
| 模板兼容 | 自动迁移补入四个地址固定条目,校验升级为 6 个固定条目各恰一次 | 旧模板免手工迁移 |
| 配置存储 | 新建独立 `logConfig.json`(与 AppConfig 分离) | 用户明确选择 |
| 日志等级 | 5 级:debug / info / warn / error / fatal | 用户确认 |
| api info 输出 | 按实际发送参数输出(当前有 model/baseUrl/组合提示词,温度等暂无则不输出) | 用户确认 |
| 集成方案 | 模板占位符 + 独立世界书库 | 方案 A,用户选定 |
| UI | 独立全屏页面 WorldBooksView | 与 TemplatesView 同级 |

## 3. 数据模型(shared/types.ts 新增/扩展)

```ts
// 世界书地址(即模板中的四个新固定条目 id)
export type WorldBookAddress = 'character_before' | 'character_after' | 'system_depth' | 'user_depth'

// 模板固定条目扩充:原 chat_history/user_input + 四个地址
export type FixedEntryId = 'chat_history' | 'user_input' | WorldBookAddress

export interface WorldBookEntry {
  id: string
  name: string                    // 条目名称
  address: WorldBookAddress       // 地址(决定 role 与插入位置)
  order: number                   // 顺序:同地址内小到大;相等按条目自身顺序
  mode: 'constant' | 'trigger'    // 常驻 / 触发
  triggerKeywords: string[]       // 触发关键词(逗号拆分)
  excludeKeywords: string[]       // 排除关键词(逗号拆分)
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

export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'fatal'

export interface LogConfig {
  level: LogLevel                 // 最低输出等级:低于它的不输出
  apiInfo: {
    accessDetails: boolean        // 是否输出端点(model/baseUrl)
    prompt: boolean               // 是否输出温度/重复度/最大token/组合后的提示词
  }
}
```

说明:

- `AppConfig` 增加 `activeWorldBookId: string | null`,`DEFAULT_CONFIG` 同步;
- `LogLevel` 由现有 `'debug' | 'info'` 扩展为 5 级(向后兼容:现有 debug/info 调用不变);
- `DEFAULT_LOG_CONFIG = { level: 'info', apiInfo: { accessDetails: true, prompt: true } }`;
- 存储位置:`userData/data/worldbooks/<id>.json`(与 templates 同级);`userData/data/logConfig.json`。

## 4. role 映射表(拼接时由地址决定,条目不存 role)

| 地址 | 固定条目 id | role |
|---|---|---|
| 角色定义前 | `character_before` | user |
| 角色定义后 | `character_after` | user |
| 系统深度 | `system_depth` | system |
| 用户深度 | `user_depth` | user |

## 5. 触发判定引擎(新服务 worldBookEngine.ts,纯函数)

```ts
// 拆分逗号分隔关键词(英文逗号,trim + 忽略大小写;去空)
export function parseKeywords(raw: string): string[]

// 是否命中触发:常驻恒 true;触发 = 含任一触发关键词 && 不含任一排除关键词(忽略大小写)
export function shouldInsert(entry: WorldBookEntry, userInput: string): boolean

// 某地址下所有命中条目,按 order 小到大排序,order 相等按 entries 数组原顺序(稳定排序)
export function collectEntries(worldBook: WorldBook, address: WorldBookAddress, userInput: string): WorldBookEntry[]

// 地址 → role 映射
export const ADDRESS_ROLE: Record<WorldBookAddress, PromptRole>
```

## 6. 拼接规则改造(promptEngine.ts)

- `buildMessages(template, history, userInput, worldBook?)` 增加可选第四参;
- 遍历 `template.order` 时:
  - `chat_history` / `user_input` → 行为不变;
  - 命中四个地址固定条目之一(`character_before` / `character_after` / `system_depth` / `user_depth`):
    - `worldBook` 为空 → 展开为空(不插入任何消息);
    - 否则取 `collectEntries(worldBook, address, userInput)`,逐条按 `ADDRESS_ROLE[address]` 生成消息;
- `FIXED_ENTRY_IDS` 扩展为 6 个:`['chat_history', 'user_input', 'character_before', 'character_after', 'system_depth', 'user_depth']`;
- `validateTemplate` 升级:6 个固定条目各恰一次(缺失/重复抛 `ERR_INVALID_TEMPLATE`),文本条目规则不变;
- **旧模板迁移**:新模板默认 order = `['chat_history', 'user_input', 'character_before', 'character_after', 'system_depth', 'user_depth']`;旧模板在 `getTemplate` / `updateTemplate` 读取时,将缺失的地址固定条目按上述顺序追加到 order 末尾。

## 7. 错误处理

复用现有 `ChatError` 模式:

| 错误码 | 触发场景 | UI 表现 |
|---|---|---|
| `ERR_NO_WORLD_BOOK` | 发送时无激活世界书或激活世界书已被删除 | 发送被拒,提示「请先在世界书页创建并激活一个世界书」 |
| `ERR_INVALID_TEMPLATE` | 模板 6 固定条目缺失/重复等校验失败 | 拒绝保存并提示 |
| 存储读写失败 | 世界书 CRUD / logConfig 读写失败 | IPC 返回错误,渲染进程提示,数据不静默丢失 |

## 8. 存储层(storage.ts 新增)

```ts
listWorldBooks(): Promise<WorldBookSummary[]>
createWorldBook(): Promise<WorldBook>            // 默认 name='新世界书', entries=[]
getWorldBook(id): Promise<WorldBook | null>
updateWorldBook(worldBook: WorldBook): Promise<void>  // 刷新 updatedAt
deleteWorldBook(id): Promise<void>

loadLogConfig(): Promise<LogConfig>              // 读 userData/data/logConfig.json,缺省用默认
saveLogConfig(config: LogConfig): Promise<void>
```

- `WorldBookSummary` 加入 shared/types.ts;
- 路径校验与 `templatePath` 相同(拒绝 `/` `\` `..`),统一封装 `worldBookPath(dataDir, id)`;
- 迁移:`getTemplate` 读取时补齐缺失地址条目;`updateTemplate` 保存前也校验补齐(确保旧模板升级后仍可保存)。

## 9. IPC 通道与 preload 桥

新增 `src/main/ipc/worldbooks.ts`,并在 `window.api` 白名单扩展:

| 通道 | 方向 | 说明 |
|---|---|---|
| `worldbooks:list` | renderer → main | 列出全部世界书摘要 |
| `worldbooks:get` | renderer → main | 读取单个世界书(entries) |
| `worldbooks:create` | renderer → main | 新建世界书,默认 name='新世界书'、entries=[] |
| `worldbooks:update` | renderer → main | 全量保存(名称 + entries),含校验 |
| `worldbooks:delete` | renderer → main | 删除世界书;若是激活世界书则同步清空 `activeWorldBookId` |
| `worldbooks:setActive` | renderer → main | 设置激活世界书 id(校验存在) |
| `worldbooks:getActive` | renderer → main | 读取激活世界书 id |
| `logConfig:get` | renderer → main | 读取日志配置 |
| `logConfig:save` | renderer → main | 保存日志配置 |

`shared/types.ts` 的 `Api` 接口同步增加对应方法;`src/preload/index.ts` 用 `ipcRenderer.invoke` 桥接。

## 10. 日志改造(logger.ts)

- `log()` 增加等级过滤:未初始化时静默(不变);初始化后按 `LogConfig.level` 决定是否输出(低于 level 不打印不写盘);
- `initLogger(dataDir)` 后内部缓存 LogConfig(首次异步加载,加载前按默认 level 输出);
- `LogLevel` 类型扩展为 5 级并统一放 `shared/types.ts`(由 logger.ts 从 shared 导入,storage.ts 的 `LogConfig` 副本同步),现有 debug/info 调用点不变;
- 新增 apiInfo 相关日志输出点:
  - `accessDetails`:`streamChat` 发送请求时日志显示 `model=xxx baseUrl=xxx`;
  - `prompt`:发送前输出 `temperature=... repetitionPenalty=... maxTokens=...`(按实际参数,暂无则不输出)+ 组合后的完整 messages(逐条 `[role] content` 摘要或全文)。

## 11. 发送链路改造(chat.ts / runChat)

```
runChat:
  loadConfig → apiKey 校验(ERR_NO_CONFIG)
  → activeTemplateId 为空或模板不存在 → ERR_NO_TEMPLATE
  → activeWorldBookId 为空或世界书不存在 → ERR_NO_WORLD_BOOK
  → getTemplate + getWorldBook + getConversation
  → buildMessages(template, history, content, worldBook) 得到最终 messages
  → (日志开关:accessDetails / prompt 输出)
  → streamChat(messages)
```

## 12. UI(独立全屏页面 WorldBooksView)

新增 `src/renderer/src/components/WorldBooksView.tsx`(镜像 TemplatesView 结构),入口放主界面顶部(Sidebar「模板」旁加「世界书」按钮),App.tsx 状态切换 ChatView / TemplatesView / WorldBooksView。

**左栏 — 世界书列表:**

- 列出全部世界书(名称 + 激活标记);
- 「新建世界书」按钮;
- 每行:「设为激活」、重命名、删除(删除激活世界书时提示并清除激活状态)。

**右栏 — 条目编辑器(编辑当前选中世界书):**

- 顶部世界书名(可编辑);
- 条目列表,每行:
  - **名称**文本框 + **地址**下拉(角色定义前 / 角色定义后 / 系统深度 / 用户深度);
  - **模式**切换(常驻 / 触发);
  - **顺序**数字输入;
  - 触发模式下:**触发关键词**输入(逗号分隔)、**排除关键词**输入(逗号分隔);常驻模式隐藏关键词输入(常驻不受排除影响);
  - **内容**文本域;
  - 上移/下移/删除;
- 「添加条目」按钮(默认:名称「新条目」、地址 character_before、模式常驻、顺序 0、空内容);
- 所有修改**即时保存**(调用 `worldbooks:update`),不做未保存状态管理。

**模板页 TemplatesView 更新:**

- 固定条目区显示 6 个固定条目(新增四地址:角色定义前/后、系统深度、用户深度),灰显锁定、可上下移动;
- 标签说明:「插入该地址下命中的世界书条目」。

## 13. 测试(vitest)

1. `worldBookEngine.test.ts` — parseKeywords 拆分、shouldInsert(常驻/触发/排除/大小写)、collectEntries 排序与稳定序;
2. `promptEngine.test.ts` 扩展 — 四地址展开、worldBook 为空不插入、无地址条目时跳过、validateTemplate 6 固定条目、旧模板迁移补齐;
3. `storage.test.ts` 扩展 — 世界书 CRUD、删除激活世界书清空 activeWorldBookId、logConfig 读写默认值;
4. `worldbooks.test.ts`(IPC)— 激活/删除联动、更新校验;
5. `chat.test.ts` 更新 — 无激活世界书返回 `ERR_NO_WORLD_BOOK`;有世界书时 buildMessages 传入 worldBook;
6. `logger.test.ts` 扩展 — 等级过滤、apiInfo 开关。

## 14. 非目标(本阶段不做)

- 世界书导出 / 导入;
- 按会话绑定世界书;
- 上下文长度截断 / token 统计;
- 温度 / 重复度 / 最大 token 设置项(日志开关先行,参数出现后自动带出);
- 角色卡系统(角色定义地址目前由世界书条目填充)。
