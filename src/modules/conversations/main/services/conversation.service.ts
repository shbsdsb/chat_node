import { randomUUID } from 'crypto'
import { join } from 'path'
import { log } from '@core/logger/logger.service'
import { deleteFile, listJsonFiles, readJsonFile, safePath, writeJsonFile } from '@core/storage/jsonStorage.service'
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
