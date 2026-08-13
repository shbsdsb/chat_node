import { describe, expect, it } from 'vitest'
import { buildMessages, migrateTemplate, validateTemplate } from '../../src/modules/chat/main/services/promptEngine.service'
import { ChatError } from '../../src/modules/chat/main/services/ai.service'
import type { Message } from '../../src/modules/conversations/shared/conversation.types'
import type { PromptTemplate } from '../../src/modules/templates/shared/template.types'
import type { WorldBook, WorldBookEntry } from '../../src/modules/world-books/shared/worldBook.types'

function makeTemplate(overrides: Partial<PromptTemplate> = {}): PromptTemplate {
  return {
    id: 't1',
    name: '角色扮演',
    createdAt: 1,
    updatedAt: 1,
    order: ['chat_history', 'e1', 'user_input', 'character_before', 'character_after', 'system_depth', 'user_depth'],
    entries: [{ id: 'e1', role: 'system', content: '你是猫娘助手', kind: 'text' }],
    ...overrides
  }
}

const history: Message[] = [
  { id: 'm1', role: 'assistant', content: '你好', createdAt: 1 },
  { id: 'm2', role: 'user', content: '嗨', createdAt: 2 }
]

function wbEntry(overrides: Partial<WorldBookEntry> = {}): WorldBookEntry {
  return {
    id: 'w1',
    name: '城市',
    address: 'system_depth',
    order: 0,
    mode: 'constant',
    triggerKeywords: [],
    excludeKeywords: [],
    content: '伊甸城是科技都市',
    ...overrides
  }
}

function makeWorldBook(entries: WorldBookEntry[]): WorldBook {
  return { id: 'b1', name: '主世界', createdAt: 1, updatedAt: 1, entries }
}

describe('buildMessages', () => {
  it('按 order 顺序拼接:chat_history 展开、文本条目原样、user_input 替换', () => {
    const msgs = buildMessages(makeTemplate(), history, '今天的天气?')
    expect(msgs).toEqual([
      { role: 'assistant', content: '你好' },
      { role: 'user', content: '嗨' },
      { role: 'system', content: '你是猫娘助手' },
      { role: 'user', content: '今天的天气?' }
    ])
  })

  it('chat_history 为空历史时展开为空', () => {
    const msgs = buildMessages(makeTemplate(), [], 'hi')
    expect(msgs).toEqual([
      { role: 'system', content: '你是猫娘助手' },
      { role: 'user', content: 'hi' }
    ])
  })

  it('order 为空时抛 ERR_EMPTY_TEMPLATE', () => {
    const t = makeTemplate({ order: [], entries: [] })
    expect(() => buildMessages(t, history, 'hi')).toThrowError(
      expect.objectContaining({ code: 'ERR_EMPTY_TEMPLATE' }) as Error
    )
  })

  it('缺少固定条目时抛 ERR_INVALID_TEMPLATE', () => {
    const t = makeTemplate({ order: ['e1'] })
    expect(() => buildMessages(t, history, 'hi')).toThrowError(
      expect.objectContaining({ code: 'ERR_INVALID_TEMPLATE' }) as Error
    )
  })

  it('文本条目 id 指向不存在条目时抛 ERR_INVALID_TEMPLATE', () => {
    const t = makeTemplate({ order: ['chat_history', 'nope', 'user_input'] })
    expect(() => buildMessages(t, history, 'hi')).toThrowError(
      expect.objectContaining({ code: 'ERR_INVALID_TEMPLATE' }) as Error
    )
  })
})

describe('migrateTemplate', () => {
  it('旧模板缺失地址固定条目时按默认顺序追加到末尾', () => {
    const old = makeTemplate({ order: ['chat_history', 'user_input'], entries: [] })
    const migrated = migrateTemplate(old)
    expect(migrated.order).toEqual([
      'chat_history',
      'user_input',
      'character_before',
      'character_after',
      'system_depth',
      'user_depth'
    ])
  })

  it('已含全部固定条目的模板原样返回(不重复追加)', () => {
    const t = makeTemplate()
    expect(migrateTemplate(t).order).toEqual(t.order)
  })
})

describe('buildMessages with worldBook', () => {
  it('四个地址固定条目处展开对应地址命中条目,role 由地址决定', () => {
    const t = makeTemplate({
      order: ['system_depth', 'chat_history', 'user_input', 'character_before', 'character_after', 'user_depth']
    })
    const wb = makeWorldBook([
      wbEntry({ id: 'a', address: 'system_depth', order: 1, content: '科技都市' }),
      wbEntry({ id: 'b', address: 'system_depth', order: 0, content: '人口千万' }),
      wbEntry({ id: 'c', address: 'user_depth', mode: 'trigger', triggerKeywords: ['星港'], content: '不应出现' })
    ])
    const msgs = buildMessages(t, history, '去伊甸城', wb)
    expect(msgs).toEqual([
      { role: 'system', content: '人口千万' },
      { role: 'system', content: '科技都市' },
      { role: 'assistant', content: '你好' },
      { role: 'user', content: '嗨' },
      { role: 'user', content: '去伊甸城' }
    ])
  })

  it('worldBook 为空时地址条目展开为空', () => {
    const t = makeTemplate({
      order: ['system_depth', 'chat_history', 'user_input', 'character_before', 'character_after', 'user_depth']
    })
    const msgs = buildMessages(t, history, 'hi', null)
    expect(msgs).toEqual([
      { role: 'assistant', content: '你好' },
      { role: 'user', content: '嗨' },
      { role: 'user', content: 'hi' }
    ])
  })

  it('地址条目在 user_input 之后时,展开内容也位于其后', () => {
    const t = makeTemplate({
      order: ['chat_history', 'user_input', 'character_before', 'character_after', 'system_depth', 'user_depth']
    })
    const wb = makeWorldBook([wbEntry({ id: 'a', address: 'character_before', content: '你是来自东方的旅人' })])
    const msgs = buildMessages(t, history, 'hi', wb)
    expect(msgs[msgs.length - 1]).toEqual({ role: 'user', content: '你是来自东方的旅人' })
  })
})

describe('validateTemplate', () => {
  it('合法模板不抛错', () => {
    expect(() => validateTemplate(makeTemplate())).not.toThrow()
  })

  it('名称为空时抛 ERR_INVALID_TEMPLATE', () => {
    expect(() => validateTemplate(makeTemplate({ name: '  ' }))).toThrowError(
      expect.objectContaining({ code: 'ERR_INVALID_TEMPLATE' }) as Error
    )
  })

  it('固定条目重复时抛 ERR_INVALID_TEMPLATE', () => {
    const t = makeTemplate({ order: ['chat_history', 'chat_history', 'user_input'] })
    expect(() => validateTemplate(t)).toThrowError(
      expect.objectContaining({ code: 'ERR_INVALID_TEMPLATE' }) as Error
    )
  })

  it('entries 内 id 重复时抛 ERR_INVALID_TEMPLATE', () => {
    const t = makeTemplate({
      entries: [
        { id: 'e1', role: 'system', content: 'a', kind: 'text' },
        { id: 'e1', role: 'user', content: 'b', kind: 'text' }
      ]
    })
    expect(() => validateTemplate(t)).toThrowError(
      expect.objectContaining({ code: 'ERR_INVALID_TEMPLATE' }) as Error
    )
  })

  it('ChatError 实例可被 instanceof 识别', () => {
    expect(new ChatError('ERR_INVALID_TEMPLATE', 'x') instanceof ChatError).toBe(true)
  })
})
