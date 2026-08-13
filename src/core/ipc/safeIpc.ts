import { ipcMain } from 'electron'

/**
 * 类型化的 ipcMain.handle 封装:通道名与参数/返回值均静态约束。
 * 仅用于请求-响应通道;事件推送(chat:delta/done/error)不走此封装。
 */
export function typedIpcMain<Ch extends string, Args extends unknown[], Res>(
  channel: Ch,
  handler: (...args: Args) => Promise<Res> | Res
): void {
  ipcMain.handle(channel, handler as (...args: unknown[]) => unknown)
}
