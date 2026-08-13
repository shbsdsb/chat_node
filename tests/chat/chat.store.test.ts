import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { streamingBuf, useChatStore } from '../../src/modules/chat/renderer/store'
import { useConversationStore } from '../../src/modules/conversations/renderer/store'

// 捕获 window.api 事件订阅回调,测试中手动触发
const listeners: { delta?: (p: { conversationId: string; delta: string }) => void; done?: (p: { conversationId: string }) => void; error?: (p: { conversationId: string; error: { code: string; message: string } }) => void } = {}

function installWindowApi() {
  ;(globalThis as { window?: unknown }).window = {
    api: {
      onChatDelta: vi.fn((cb: (p: { conversationId: string; delta: string }) => void) => {
        listeners.delta = cb
        return () => { delete listeners.delta }
      }),
      onChatDone: vi.fn((cb: (p: { conversationId: string }) => void) => {
        listeners.done = cb
        return () => { delete listeners.done }
      }),
      onChatError: vi.fn((cb: (p: { conversationId: string; error: { code: string; message: string } }) => void) => {
        listeners.error = cb
        return () => { delete listeners.error }
      })
    }
  }
}

describe('useChatStore.subscribeStream(回归:流式聊天 UI 失效)', () => {
  let unsubscribe: () => void

  beforeEach(() => {
    installWindowApi()
    // 重置 store 状态与流式缓冲(streamingBuf 为模块级,跨测试会残留)
    for (const k of Object.keys(streamingBuf)) delete streamingBuf[k]
    useChatStore.setState({ streaming: '', streamingId: null, error: null })
    useConversationStore.setState({ conversations: [], currentId: null, current: null })
  })

  afterEach(() => {
    unsubscribe?.()
    useChatStore.getState().setError(null)
    useChatStore.setState({ streaming: '', streamingId: null, error: null })
  })

  it('当前会话收到 delta 时:置位 streamingId 并累积 streaming 文本', () => {
    useConversationStore.getState().setCurrentId('c1')
    unsubscribe = useChatStore.getState().subscribeStream()

    listeners.delta!({ conversationId: 'c1', delta: '你' })
    expect(useChatStore.getState().streamingId).toBe('c1') // 主动置位,不再恒为 null
    expect(useChatStore.getState().streaming).toBe('你')

    listeners.delta!({ conversationId: 'c1', delta: '好' })
    expect(useChatStore.getState().streaming).toBe('你好')
  })

  it('非当前会话的 delta 不污染当前 streaming', () => {
    useConversationStore.getState().setCurrentId('c1')
    unsubscribe = useChatStore.getState().subscribeStream()

    listeners.delta!({ conversationId: 'c2', delta: '别的会话' })
    expect(useChatStore.getState().streaming).toBe('')
    expect(useChatStore.getState().streamingId).toBeNull()
  })

  it('done 事件清空 streaming 与 streamingId', () => {
    useConversationStore.getState().setCurrentId('c1')
    unsubscribe = useChatStore.getState().subscribeStream()

    listeners.delta!({ conversationId: 'c1', delta: 'hi' })
    expect(useChatStore.getState().streaming).toBe('hi')
    listeners.done!({ conversationId: 'c1' })
    expect(useChatStore.getState().streaming).toBe('')
    expect(useChatStore.getState().streamingId).toBeNull()
  })

  it('error 事件(非 ERR_CANCELLED)设置 error 并清空 streaming', () => {
    useConversationStore.getState().setCurrentId('c1')
    unsubscribe = useChatStore.getState().subscribeStream()

    listeners.delta!({ conversationId: 'c1', delta: 'hi' })
    listeners.error!({ conversationId: 'c1', error: { code: 'ERR_API', message: '网络错误' } })
    expect(useChatStore.getState().error).toBe('网络错误')
    expect(useChatStore.getState().streaming).toBe('')
    expect(useChatStore.getState().streamingId).toBeNull()
  })

  it('ERR_CANCELLED 不设置 error(用户主动停止不弹错)', () => {
    useConversationStore.getState().setCurrentId('c1')
    unsubscribe = useChatStore.getState().subscribeStream()

    listeners.error!({ conversationId: 'c1', error: { code: 'ERR_CANCELLED', message: '已取消' } })
    expect(useChatStore.getState().error).toBeNull()
  })
})
