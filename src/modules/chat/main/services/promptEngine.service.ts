import { ChatError } from './ai.service'
import type { Message } from '@modules/conversations/shared/conversation.types'
import type { ChatRequestMessage } from './ai.service'
import type { FixedEntryId, PromptEntry, PromptTemplate } from '@modules/templates/shared/template.types'
import type { WorldBook, WorldBookAddress } from '@modules/world-books/shared/worldBook.types'
import { ADDRESS_ROLE, collectEntries } from '@modules/world-books/main/services/worldBookEngine.service'

export const FIXED_ENTRY_IDS: FixedEntryId[] = [
  'chat_history',
  'user_input',
  'character_before',
  'character_after',
  'system_depth',
  'user_depth'
]

// 迁移时固定条目的追加顺序(旧模板缺失时按此顺序补到末尾)
export const DEFAULT_FIXED_ORDER: FixedEntryId[] = FIXED_ENTRY_IDS

// 世界书地址固定条目(显式集合,避免字符串键误判文本条目 id)
const ADDRESS_IDS: WorldBookAddress[] = ['character_before', 'character_after', 'system_depth', 'user_depth']

const VALID_ROLES: PromptEntry['role'][] = ['system', 'user', 'assistant']

export function migrateTemplate(template: PromptTemplate): PromptTemplate {
  const order = [...template.order]
  let changed = false
  for (const f of FIXED_ENTRY_IDS) {
    if (!order.includes(f)) {
      order.push(f)
      changed = true
    }
  }
  return changed ? { ...template, order } : template
}

export function validateTemplate(template: PromptTemplate): void {
  if (!template.name.trim()) {
    throw new ChatError('ERR_INVALID_TEMPLATE', '模板名称不能为空')
  }
  const fixedCount: Record<FixedEntryId, number> = {
    chat_history: 0,
    user_input: 0,
    character_before: 0,
    character_after: 0,
    system_depth: 0,
    user_depth: 0
  }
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
    if (FIXED_ENTRY_IDS.includes(item as FixedEntryId)) {
      fixedCount[item as FixedEntryId] += 1
      if (fixedCount[item as FixedEntryId] > 1) {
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
  userInput: string,
  worldBook: WorldBook | null = null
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
    } else if (ADDRESS_IDS.includes(item as WorldBookAddress)) {
      if (worldBook) {
        const address = item as WorldBookAddress
        const role = ADDRESS_ROLE[address]
        for (const e of collectEntries(worldBook, address, userInput)) {
          messages.push({ role, content: e.content })
        }
      }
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
