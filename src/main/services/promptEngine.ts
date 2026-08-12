import { ChatError } from './ai'
import type { Message } from './storage'
import type { ChatRequestMessage } from './ai'
import type { FixedEntryId, PromptEntry, PromptTemplate } from '../../shared/types'

export const FIXED_ENTRY_IDS: FixedEntryId[] = ['chat_history', 'user_input']

const VALID_ROLES: PromptEntry['role'][] = ['system', 'user', 'assistant']

export function validateTemplate(template: PromptTemplate): void {
  if (!template.name.trim()) {
    throw new ChatError('ERR_INVALID_TEMPLATE', '模板名称不能为空')
  }
  const fixedCount: Record<FixedEntryId, number> = { chat_history: 0, user_input: 0 }
  const seenEntryIds = new Set<string>()
  const entryIdSet = new Set(template.entries.map((e) => e.id))

  for (const e of template.entries) {
    if (e.kind !== 'text' || !VALID_ROLES.includes(e.role)) {
      throw new ChatError('ERR_INVALID_TEMPLATE', '条目 role 或类型不合法')
    }
    if (seenEntryIds.has(e.id)) {
      throw new ChatError('ERR_INVALID_TEMPLATE', `条目 id 重复: ${e.id}`)
    }
    seenEntryIds.add(e.id)
  }

  for (const item of template.order) {
    if (item === 'chat_history' || item === 'user_input') {
      fixedCount[item] += 1
      if (fixedCount[item] > 1) {
        throw new ChatError('ERR_INVALID_TEMPLATE', `固定条目 ${item} 重复`)
      }
    } else if (!entryIdSet.has(item)) {
      throw new ChatError('ERR_INVALID_TEMPLATE', `条目不存在: ${item}`)
    }
  }

  for (const f of FIXED_ENTRY_IDS) {
    if (fixedCount[f] !== 1) {
      throw new ChatError('ERR_INVALID_TEMPLATE', `缺少固定条目 ${f}`)
    }
  }
}

export function buildMessages(
  template: PromptTemplate,
  history: Message[],
  userInput: string
): ChatRequestMessage[] {
  if (template.order.length === 0) {
    throw new ChatError('ERR_EMPTY_TEMPLATE', '模板未生成任何消息')
  }
  validateTemplate(template)
  const entriesById = new Map(template.entries.map((e) => [e.id, e]))
  const messages: ChatRequestMessage[] = []
  for (const item of template.order) {
    if (item === 'chat_history') {
      for (const m of history) {
        messages.push({ role: m.role, content: m.content })
      }
    } else if (item === 'user_input') {
      messages.push({ role: 'user', content: userInput })
    } else {
      const entry = entriesById.get(item) as PromptEntry
      messages.push({ role: entry.role, content: entry.content })
    }
  }
  if (messages.length === 0) {
    throw new ChatError('ERR_EMPTY_TEMPLATE', '模板未生成任何消息')
  }
  return messages
}
