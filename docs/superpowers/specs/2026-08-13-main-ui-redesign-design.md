# 主界面 UI 改版设计(基于命令.md 原型)

日期:2026-08-13
状态:已确认

## 背景与目标

用户提供 `命令.md` 中的完整 HTML 聊天界面原型("重大UI更新"),要求落地到现有 Electron + React + TypeScript 项目(agent_node)的渲染进程 UI。经澄清确认:

- **改造范围**:全部页面统一重做(主聊天界面 + 模板/世界书/设置页),共用同一套主题
- **角色名**:原型中的"苏小棠"/猫娘设定是 AI 提取 HTML 时的误判,不固化;聊天标题显示当前会话标题
- **流式交互**:打字指示器 + 流式文本结合(首 token 前显示三点指示器,之后实时流式)
- **头像**:无头像,纯气泡
- **实现方式**:CSS 变量 + 改造现有 `styles.css`,零新增第三方依赖

## 现状

- `src/renderer/src/App.tsx`:组装 Sidebar / ChatView / TemplatesView / WorldBooksView / SettingsModal;模板与世界书页为全屏替换式展示
- `src/modules/conversations/renderer/components/Sidebar.tsx`:240px 侧边栏,按钮式入口 + 会话列表
- `src/modules/chat/renderer/components/ChatView.tsx`:消息气泡 + 流式文本 + 错误气泡 + 输入区
- `src/renderer/src/styles.css`:单亮色主题,无 CSS 变量、无暗色、无动画
- 消息模型 `Message` 含 `createdAt` 时间戳,可直接渲染时间
- 测试全部在主进程/服务/状态层,渲染组件无既有测试

## 设计

### 1. 主题系统(全局设计 token)

- 迁入原型 CSS 变量到 `styles.css` 的 `:root`(亮色)与 `[data-theme="dark"]`(暗色):
  - 主色:`--primary: #2b6df6` / 暗色 `#4f7df9`,hover `#1d4ed8`,soft `rgba(43,109,246,0.12)`
  - 背景:`--bg`、`--bg-secondary`、`--sidebar-bg`(半透明 + backdrop blur)
  - 边框/文本:`--border`、`--text-main`、`--text-secondary`、`--text-muted`
  - 气泡:`--bubble-left/-text`、`--bubble-right/-text`
  - 其他:`--shadow-sm/md`、`--radius-md/lg`、`--transition`、`--font-sans`
- `data-theme` 属性挂在 `<html>`;初始化优先级:localStorage → `prefers-color-scheme` → 亮色
- 切换入口:聊天区 header 右侧主题按钮,SVG 图标随主题切换(月/日)
- 状态管理:轻量 `useTheme` hook(React state + localStorage + `document.documentElement` 副作用),放 `src/renderer/src/useTheme.ts`,不新增 zustand store
- 影响范围:聊天/模板/世界书/设置全部页面共用变量,暗色自动适配

### 2. 主聊天界面(Sidebar + ChatView)

**侧边栏**(`Sidebar.tsx` 改 markup,类名对齐原型):
- 宽 280px,`--sidebar-bg` + `backdrop-filter: blur(20px)`
- 渐变"新建对话"按钮(`linear-gradient(135deg, #4f7df9, #2b6df6)`),hover 上浮 + 阴影加深 + `translateY(-1px)`
- 菜单项:模板 / 世界书 / 设置,带 26px SVG 图标块,active 态 `--primary-soft` 背景 + 左侧 3px 指示条
- 会话列表:当前项高亮(`--primary-soft`),每项带删除按钮,至少保留一个会话(沿用现有逻辑)

**聊天区**(`ChatView.tsx` 改 markup):
- header:左侧当前会话标题(无会话显示"新对话"),右侧主题切换按钮(圆角 icon-btn)
- 消息区:
  - 左/右气泡(用户靠右 `--bubble-right`,AI 靠左 `--bubble-left`),`border-bottom-*-radius: 4px` 尾角,`--radius-lg` 主体,`--shadow-sm` hover `--shadow-md`
  - 每条消息渲染 `createdAt` 时间戳(`toLocaleTimeString('zh-CN', {hour, minute})`),靠气泡对齐
  - 入场动画 `messageIn`(fade + translateY,0.4s)
  - 空状态:"开始一段新对话吧"居中 `--text-muted`
  - 错误气泡:保留现有"去设置/去模板/去世界书"跳转按钮逻辑,视觉套新样式
- 流式:发送后显示三点打字指示器(`typing-indicator` 动画),收到首 token 后替换为实时流式文本气泡(沿用现有 `streaming` 渲染)
- 输入区:textarea 自适应高度(上限 200px),空文本禁用发送按钮,流式中显示"停止"按钮(现有逻辑保留)

### 3. 模板 / 世界书 / 设置页适配

- TemplatesView / WorldBooksView:两栏布局(侧栏列表 + 编辑区)结构、数据流、交互逻辑完全不动;样式类迁移到新 CSS 变量体系(背景/边框/输入控件/按钮统一 token),暗色自动适配
- SettingsModal:遮罩 + 弹窗套新变量(圆角 `--radius-lg`、深浅色)

### 4. 移动端适配(仅交互层)

- ≤768px:聊天区 header 显示汉堡按钮,点击开合侧边栏(加 `open` 类)并显示全屏遮罩 overlay;点击遮罩/新会话/选中会话时关闭;宽屏 resize 自动复位
- 状态放 App(或 Sidebar 内部 state),纯 className 切换,不动布局引擎

### 5. 验证

- `npm run typecheck`(主进程 + 渲染进程两个 tsconfig)
- `npm test`(存量测试保持全绿,本改动不触碰主进程逻辑)
- `npm run build`(electron-vite 构建)
- 渲染组件无既有单测,不新增(主题 hook 为纯浏览器 API 依赖)

## 非目标

- 不改动任何主进程 / IPC / store / service 逻辑
- 不新增第三方依赖
- 不实现原型中的假回复模拟逻辑(真实流式已存在)
- 不固化任何角色名/猫娘视觉元素
