import { promises as fs } from 'fs'
import { join } from 'path'
import { randomUUID } from 'crypto'
import type { LogConfig, PromptTemplate, PromptTemplateSummary, WorldBook, WorldBookSummary } from '../../shared/types'
import { migrateTemplate } from './promptEngine'
import { log } from './logger'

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

export interface Storage {
  listConversations(): Promise<ConversationSummary[]>
  createConversation(title?: string): Promise<Conversation>
  getConversation(id: string): Promise<Conversation | null>
  deleteConversation(id: string): Promise<void>
  saveMessage(conversationId: string, message: Message): Promise<void>
  loadConfig(): Promise<AppConfig>
  saveConfig(config: AppConfig): Promise<void>
  listTemplates(): Promise<PromptTemplateSummary[]>
  createTemplate(): Promise<PromptTemplate>
  getTemplate(id: string): Promise<PromptTemplate | null>
  updateTemplate(template: PromptTemplate): Promise<void>
  deleteTemplate(id: string): Promise<void>
  listWorldBooks(): Promise<WorldBookSummary[]>
  createWorldBook(): Promise<WorldBook>
  getWorldBook(id: string): Promise<WorldBook | null>
  updateWorldBook(worldBook: WorldBook): Promise<void>
  deleteWorldBook(id: string): Promise<void>
  loadLogConfig(): Promise<LogConfig>
  saveLogConfig(config: LogConfig): Promise<void>
}

function conversationsDir(dataDir: string): string {
  return join(dataDir, 'conversations')
}

function conversationPath(dataDir: string, id: string): string {
  return join(conversationsDir(dataDir), `${id}.json`)
}

function configPath(dataDir: string): string {
  return join(dataDir, 'config.json')
}

function templatesDir(dataDir: string): string {
  return join(dataDir, 'templates')
}

function templatePath(dataDir: string, id: string): string {
  if (id.includes('/') || id.includes('\\') || id.includes('..')) {
    throw new Error(`Invalid template id: ${id}`)
  }
  return join(templatesDir(dataDir), `${id}.json`)
}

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

export function createStorage(dataDir: string): Storage {
  async function listConversations(): Promise<ConversationSummary[]> {
    log('debug', 'GET', '后端', '本地', '读取会话目录')
    const dir = conversationsDir(dataDir)
    await fs.mkdir(dir, { recursive: true })
    const files = await fs.readdir(dir)
    const summaries: ConversationSummary[] = []
    for (const file of files) {
      if (!file.endsWith('.json')) continue
      try {
        const raw = await fs.readFile(join(dir, file), 'utf-8')
        const conv = JSON.parse(raw) as Conversation
        summaries.push({ id: conv.id, title: conv.title, createdAt: conv.createdAt, updatedAt: conv.updatedAt })
      } catch {
        // 跳过损坏文件
      }
    }
    const sorted = summaries.sort((a, b) => b.updatedAt - a.updatedAt)
    log('debug', '200', '本地', '后端', `会话 ${sorted.length} 条`)
    return sorted
  }

  async function createConversation(title = '新对话'): Promise<Conversation> {
    log('debug', 'POST', '后端', '本地', '创建会话')
    const now = Date.now()
    const conv: Conversation = { id: randomUUID(), title, createdAt: now, updatedAt: now, messages: [] }
    await fs.mkdir(conversationsDir(dataDir), { recursive: true })
    await fs.writeFile(conversationPath(dataDir, conv.id), JSON.stringify(conv, null, 2), 'utf-8')
    log('debug', '200', '本地', '后端', `会话 ${conv.id}`)
    return conv
  }

  async function getConversation(id: string): Promise<Conversation | null> {
    log('debug', 'GET', '后端', '本地', `读取会话 ${id}`)
    try {
      const raw = await fs.readFile(conversationPath(dataDir, id), 'utf-8')
      log('debug', '200', '本地', '后端', `会话 ${id}`)
      return JSON.parse(raw) as Conversation
    } catch {
      log('debug', '404', '本地', '后端', `会话不存在 ${id}`)
      return null
    }
  }

  async function deleteConversation(id: string): Promise<void> {
    log('debug', 'DELETE', '后端', '本地', `删除会话 ${id}`)
    await fs.rm(conversationPath(dataDir, id), { force: true })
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
    await fs.writeFile(conversationPath(dataDir, conversationId), JSON.stringify(conv, null, 2), 'utf-8')
    log('debug', '200', '本地', '后端', `已保存 ${conversationId}`)
  }

  async function loadConfig(): Promise<AppConfig> {
    log('debug', 'GET', '后端', '本地', '读取配置')
    try {
      const raw = await fs.readFile(configPath(dataDir), 'utf-8')
      log('debug', '200', '本地', '后端', '配置已加载')
      return { ...DEFAULT_CONFIG, ...(JSON.parse(raw) as Partial<AppConfig>) }
    } catch {
      log('debug', '200', '本地', '后端', '配置不存在,使用默认值')
      return { ...DEFAULT_CONFIG }
    }
  }

  async function saveConfig(config: AppConfig): Promise<void> {
    log('debug', 'POST', '后端', '本地', '保存配置')
    await fs.mkdir(dataDir, { recursive: true })
    await fs.writeFile(configPath(dataDir), JSON.stringify(config, null, 2), 'utf-8')
    log('debug', '200', '本地', '后端', '配置已保存')
  }

  async function listTemplates(): Promise<PromptTemplateSummary[]> {
    log('debug', 'GET', '后端', '本地', '读取模板目录')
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
    await fs.mkdir(templatesDir(dataDir), { recursive: true })
    await fs.writeFile(templatePath(dataDir, t.id), JSON.stringify(t, null, 2), 'utf-8')
    log('debug', '200', '本地', '后端', `模板 ${t.id}`)
    return t
  }

  async function getTemplate(id: string): Promise<PromptTemplate | null> {
    log('debug', 'GET', '后端', '本地', `读取模板 ${id}`)
    // 非法 id 在此抛错(不被下方 catch 吞掉),与 deleteTemplate/updateTemplate 行为一致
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

  async function deleteTemplate(id: string): Promise<void> {
    log('debug', 'DELETE', '后端', '本地', `删除模板 ${id}`)
    await fs.rm(templatePath(dataDir, id), { force: true })
    log('debug', '200', '本地', '后端', `已删除 ${id}`)
  }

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

  return {
    listConversations,
    createConversation,
    getConversation,
    deleteConversation,
    saveMessage,
    loadConfig,
    saveConfig,
    listTemplates,
    createTemplate,
    getTemplate,
    updateTemplate,
    deleteTemplate,
    listWorldBooks,
    createWorldBook,
    getWorldBook,
    updateWorldBook,
    deleteWorldBook,
    loadLogConfig,
    saveLogConfig
  }
}
