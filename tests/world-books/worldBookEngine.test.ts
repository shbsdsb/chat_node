import { describe, expect, it } from 'vitest'
import { ADDRESS_ROLE, collectEntries, parseKeywords, shouldInsert, validateWorldBook } from '../../src/modules/world-books/main/services/worldBookEngine.service'
import type { WorldBook, WorldBookEntry } from '../../src/modules/world-books/shared/worldBook.types'

function entry(overrides: Partial<WorldBookEntry> = {}): WorldBookEntry {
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

function book(entries: WorldBookEntry[]): WorldBook {
  return { id: 'b1', name: '主世界', createdAt: 1, updatedAt: 1, entries }
}

describe('ADDRESS_ROLE', () => {
  it('地址映射 role:角色前后=user,系统深度=system,用户深度=user', () => {
    expect(ADDRESS_ROLE).toEqual({
      character_before: 'user',
      character_after: 'user',
      system_depth: 'system',
      user_depth: 'user'
    })
  })
})

describe('parseKeywords', () => {
  it('按英文逗号拆分、trim、忽略大小写、去空', () => {
    expect(parseKeywords(' 伊甸城 , Eden, ,  CITY ')).toEqual(['伊甸城', 'eden', 'city'])
    expect(parseKeywords('')).toEqual([])
    expect(parseKeywords(',,')).toEqual([])
  })
})

describe('shouldInsert', () => {
  it('常驻条目恒插入', () => {
    expect(shouldInsert(entry({ mode: 'constant' }), '随便什么')).toBe(true)
  })

  it('触发条目:命中任一触发关键词则插入', () => {
    const e = entry({ mode: 'trigger', triggerKeywords: ['伊甸城', 'eden'] })
    expect(shouldInsert(e, '我要去伊甸城玩')).toBe(true)
    expect(shouldInsert(e, 'EDEN 见')).toBe(true)
  })

  it('触发条目:未命中触发关键词则不插入', () => {
    const e = entry({ mode: 'trigger', triggerKeywords: ['伊甸城'] })
    expect(shouldInsert(e, '去别的城市')).toBe(false)
  })

  it('忽略大小写:数据中大写关键词可命中小写输入', () => {
    const e = entry({ mode: 'trigger', triggerKeywords: ['EDEN'] })
    expect(shouldInsert(e, '伊甸城 eden')).toBe(true)
  })

  it('忽略大小写:大写排除关键词拦截命中输入', () => {
    const e = entry({ mode: 'trigger', triggerKeywords: ['eden'], excludeKeywords: ['RUINS'] })
    expect(shouldInsert(e, 'eden 的 ruins')).toBe(false)
  })

  it('排除关键词优先:命中排除关键词则不插入', () => {
    const e = entry({ mode: 'trigger', triggerKeywords: ['伊甸城'], excludeKeywords: ['废墟', 'ruins'] })
    expect(shouldInsert(e, '伊甸城的废墟')).toBe(false)
    expect(shouldInsert(e, 'RUINS 伊甸城')).toBe(false)
  })

  it('常驻条目不受排除关键词影响', () => {
    const e = entry({ mode: 'constant', excludeKeywords: ['废墟'] })
    expect(shouldInsert(e, '伊甸城的废墟')).toBe(true)
  })
})

describe('collectEntries', () => {
  it('只取指定地址下命中条目,按 order 小到大,相等保持原顺序', () => {
    const b = book([
      entry({ id: 'a', address: 'system_depth', order: 2, mode: 'constant', content: '第二条' }),
      entry({ id: 'b', address: 'user_depth', order: 0, mode: 'constant', content: '别的地址' }),
      entry({ id: 'c', address: 'system_depth', order: 1, mode: 'constant', content: '第一条' }),
      entry({ id: 'd', address: 'system_depth', order: 1, mode: 'trigger', triggerKeywords: ['飞船'], content: '未命中' })
    ])
    const got = collectEntries(b, 'system_depth', '去伊甸城')
    expect(got.map((e) => e.id)).toEqual(['c', 'a'])
  })

  it('worldBook.entries 为空时返回空数组', () => {
    expect(collectEntries(book([]), 'system_depth', 'x')).toEqual([])
  })
})

describe('validateWorldBook', () => {
  it('合法世界书不抛错', () => {
    expect(() => validateWorldBook(book([entry()]))).not.toThrow()
  })

  it('名称为空抛 ERR_INVALID_WORLD_BOOK', () => {
    expect(() => validateWorldBook({ ...book([entry()]), name: '  ' })).toThrowError(
      expect.objectContaining({ code: 'ERR_INVALID_WORLD_BOOK' }) as Error
    )
  })

  it('条目地址非法抛 ERR_INVALID_WORLD_BOOK', () => {
    expect(() => validateWorldBook(book([entry({ address: 'bad' as never })]))).toThrowError(
      expect.objectContaining({ code: 'ERR_INVALID_WORLD_BOOK' }) as Error
    )
  })

  it('条目 id 重复抛 ERR_INVALID_WORLD_BOOK', () => {
    expect(() => validateWorldBook(book([entry({ id: 'x' }), entry({ id: 'x' })]))).toThrowError(
      expect.objectContaining({ code: 'ERR_INVALID_WORLD_BOOK' }) as Error
    )
  })
})
