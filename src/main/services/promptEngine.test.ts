import { describe, expect, it } from 'vitest'
import { buildMessages, validateTemplate } from './promptEngine'
import { ChatError } from './ai'
import type { Message } from './storage'
import type { PromptTemplate } from '../../shared/types'

function makeTemplate(overrides: Partial<PromptTemplate> = {}): PromptTemplate {
  return {
    id: 't1',
    name: '角色扮演',
    createdAt: 1,
    updatedAt: 1,
    order: ['chat_history', 'e1', 'user_input'],
    entries: [{ id: 'e1', role: 'system', content: '你是猫娘助手', kind: 'text' }],
    ...overrides
  }
}

const history: Message[] = [
  { id: 'm1', role: 'assistant', content: '你好', createdAt: 1 },
  { id: 'm2', role: 'user', content: '嗨', createdAt: 2 }
]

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
