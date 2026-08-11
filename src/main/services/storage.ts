import { promises as fs } from 'fs'
import { join } from 'path'
import { randomUUID } from 'crypto'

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
}

export const DEFAULT_CONFIG: AppConfig = {
  apiKey: '',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini'
}

export interface Storage {
  listConversations(): Promise<ConversationSummary[]>
  createConversation(title?: string): Promise<Conversation>
  getConversation(id: string): Promise<Conversation | null>
  deleteConversation(id: string): Promise<void>
  saveMessage(conversationId: string, message: Message): Promise<void>
  loadConfig(): Promise<AppConfig>
  saveConfig(config: AppConfig): Promise<void>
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

export function createStorage(dataDir: string): Storage {
  async function listConversations(): Promise<ConversationSummary[]> {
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
    return summaries.sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async function createConversation(title = '新对话'): Promise<Conversation> {
    const now = Date.now()
    const conv: Conversation = { id: randomUUID(), title, createdAt: now, updatedAt: now, messages: [] }
    await fs.mkdir(conversationsDir(dataDir), { recursive: true })
    await fs.writeFile(conversationPath(dataDir, conv.id), JSON.stringify(conv, null, 2), 'utf-8')
    return conv
  }

  async function getConversation(id: string): Promise<Conversation | null> {
    try {
      const raw = await fs.readFile(conversationPath(dataDir, id), 'utf-8')
      return JSON.parse(raw) as Conversation
    } catch {
      return null
    }
  }

  async function deleteConversation(id: string): Promise<void> {
    await fs.rm(conversationPath(dataDir, id), { force: true })
  }

  async function saveMessage(conversationId: string, message: Message): Promise<void> {
    const conv = await getConversation(conversationId)
    if (!conv) throw new Error(`conversation not found: ${conversationId}`)
    conv.messages.push(message)
    conv.updatedAt = Date.now()
    await fs.writeFile(conversationPath(dataDir, conversationId), JSON.stringify(conv, null, 2), 'utf-8')
  }

  async function loadConfig(): Promise<AppConfig> {
    try {
      const raw = await fs.readFile(configPath(dataDir), 'utf-8')
      return { ...DEFAULT_CONFIG, ...(JSON.parse(raw) as Partial<AppConfig>) }
    } catch {
      return { ...DEFAULT_CONFIG }
    }
  }

  async function saveConfig(config: AppConfig): Promise<void> {
    await fs.mkdir(dataDir, { recursive: true })
    await fs.writeFile(configPath(dataDir), JSON.stringify(config, null, 2), 'utf-8')
  }

  return {
    listConversations,
    createConversation,
    getConversation,
    deleteConversation,
    saveMessage,
    loadConfig,
    saveConfig
  }
}
