/** 统一错误结构,与 chat:error 事件 payload 的 error 字段一致。 */
export interface IpcErrorShape {
  code: string
  message: string
}

/** 将任意错误转为 IPC 可序列化结构;ChatError 保留 code,其余记 ERR_API。 */
export function toIpcError(err: unknown): IpcErrorShape {
  if (err instanceof Error && 'code' in err && typeof (err as { code: unknown }).code === 'string') {
    return { code: (err as { code: string }).code, message: err.message }
  }
  return { code: 'ERR_API', message: err instanceof Error ? err.message : String(err) }
}
