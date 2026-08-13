import OpenAI from 'openai'
import { getLogConfig, log, logBlock } from '@core/logger/logger.service'

export interface ChatRequestMessage {
  // 拼接引擎会生成 system 消息,role 需覆盖三种角色(SDK 类型兼容)
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface ChatOptions {
  apiKey: string
  baseUrl: string
  model: string
  messages: ChatRequestMessage[]
  signal?: AbortSignal
}

export type ChatErrorCode = 'ERR_NO_CONFIG' | 'ERR_API' | 'ERR_NETWORK' | 'ERR_CANCELLED' | 'ERR_NO_TEMPLATE' | 'ERR_EMPTY_TEMPLATE' | 'ERR_INVALID_TEMPLATE' | 'ERR_NO_WORLD_BOOK' | 'ERR_INVALID_WORLD_BOOK'

export class ChatError extends Error {
  code: ChatErrorCode
  constructor(code: ChatErrorCode, message: string) {
    super(message)
    this.name = 'ChatError'
    this.code = code
  }
}

export async function streamChat(
  opts: ChatOptions,
  onDelta: (delta: string) => void,
  onThinking?: (delta: string) => void
): Promise<string> {
  if (!opts.apiKey) {
    throw new ChatError('ERR_NO_CONFIG', '未配置 API Key,请先在设置中填写')
  }
  const client = new OpenAI({ apiKey: opts.apiKey, baseURL: opts.baseUrl })
  const startedAt = Date.now()
  const cfg = getLogConfig()
  if (cfg.apiInfo.accessDetails) {
    log('info', 'POST', '后端', '外部', `${opts.baseUrl}/chat/completions model=${opts.model} messages=${opts.messages.length}`)
  } else {
    log('info', 'POST', '后端', '外部', `chat/completions messages=${opts.messages.length}`)
  }
  if (cfg.apiInfo.prompt) {
    // 组合提示词以干净多行 JSON 块输出(无每行日志前缀,content 按真实换行分行);role 着色,信息级不受 Level 过滤
    logBlock('Chat Completion request: { "messages": [', 'yellow')
    for (const m of opts.messages) {
      const roleColor = m.role === 'system' ? 'brightCyan' : m.role === 'assistant' ? 'yellow' : 'green'
      logBlock(`  { "role": "${m.role}", "content": `, roleColor)
      const contentLines = m.content.split('\n')
      for (const line of contentLines) {
        logBlock(`    ${JSON.stringify(line)}`, roleColor)
      }
      logBlock('  },', roleColor)
    }
    logBlock('] }', 'yellow')
  }
  try {
    const stream = await client.chat.completions.create(
      {
        model: opts.model,
        // ChatRequestMessage 的 role/content 是 SDK 消息类型的合法子集
        messages: opts.messages as unknown as OpenAI.Chat.Completions.ChatCompletionMessageParam[],
        stream: true
      },
      { signal: opts.signal }
    )
    let full = ''
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta
      const content = delta?.content
      if (content) {
        full += content
        onDelta(content)
      }
      const thinking = (delta as { reasoning_content?: string | null } | undefined)?.reasoning_content
      if (thinking) onThinking?.(thinking)
    }
    log('info', '200', '外部', '后端', `200 OK in ${Date.now() - startedAt}ms`)
    return full
  } catch (err) {
    if (opts.signal?.aborted) {
      log('info', '0', '外部', '后端', `已取消 in ${Date.now() - startedAt}ms`)
      throw new ChatError('ERR_CANCELLED', '已取消')
    }
    if (err instanceof ChatError) throw err
    const anyErr = err as { status?: number; message?: string }
    if (anyErr.status != null) {
      log('info', String(anyErr.status), '外部', '后端', `${anyErr.message ?? ''} in ${Date.now() - startedAt}ms`)
      throw new ChatError('ERR_API', `API 请求失败(HTTP ${anyErr.status}): ${anyErr.message ?? ''}`)
    }
    log('info', '500', '外部', '后端', `网络错误 ${anyErr.message ?? String(err)}`)
    throw new ChatError('ERR_NETWORK', `网络错误: ${anyErr.message ?? String(err)}`)
  }
}
