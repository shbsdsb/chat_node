import type { PromptRole } from '@modules/templates/shared/template.types'
import type { WorldBook, WorldBookAddress, WorldBookEntry } from '../../shared/worldBook.types'
import { ChatError } from '@modules/chat/main/services/ai.service'

export const ADDRESS_ROLE: Record<WorldBookAddress, PromptRole> = {
  character_before: 'user',
  character_after: 'user',
  system_depth: 'system',
  user_depth: 'user'
}

const VALID_ADDRESSES: WorldBookAddress[] = ['character_before', 'character_after', 'system_depth', 'user_depth']

export function parseKeywords(raw: string): string[] {
  return raw
    .split(',')
    .map((k) => k.trim().toLowerCase())
    .filter((k) => k.length > 0)
}

export function shouldInsert(entry: WorldBookEntry, userInput: string): boolean {
  if (entry.mode === 'constant') return true
  const input = userInput.toLowerCase()
  const hitTrigger = entry.triggerKeywords.some((k) => input.includes(k.toLowerCase()))
  if (!hitTrigger) return false
  return !entry.excludeKeywords.some((k) => input.includes(k.toLowerCase()))
}

export function collectEntries(
  worldBook: WorldBook,
  address: WorldBookAddress,
  userInput: string
): WorldBookEntry[] {
  return worldBook.entries
    .filter((e) => e.address === address && shouldInsert(e, userInput))
    .sort((a, b) => a.order - b.order) // Array.prototype.sort 为稳定排序,order 相等保持原顺序
}

export function validateWorldBook(worldBook: WorldBook): void {
  if (!worldBook.name.trim()) {
    throw new ChatError('ERR_INVALID_WORLD_BOOK', '世界书名称不能为空')
  }
  const seen = new Set<string>()
  for (const e of worldBook.entries) {
    if (!VALID_ADDRESSES.includes(e.address)) {
      throw new ChatError('ERR_INVALID_WORLD_BOOK', `条目地址不合法: ${e.address}`)
    }
    if (e.mode !== 'constant' && e.mode !== 'trigger') {
      throw new ChatError('ERR_INVALID_WORLD_BOOK', `条目模式不合法: ${e.mode}`)
    }
    if (seen.has(e.id)) {
      throw new ChatError('ERR_INVALID_WORLD_BOOK', `条目 id 重复: ${e.id}`)
    }
    seen.add(e.id)
  }
}
