import { ipcMain } from 'electron'
import type { IpcMainInvokeEvent } from 'electron'

/**
 * 类型化的 ipcMain.handle 封装:通道名与参数/返回值均静态约束。
 * 仅用于请求-响应通道;事件推送(chat:delta/done/error)不走此封装。
 *
 * handler 首参为 IpcMainInvokeEvent(可从中取 event.sender 用于事件推送)。
 */
export function typedIpcMain<Args extends unknown[], Res>(
  channel: string,
  handler: (event: IpcMainInvokeEvent, ...args: Args) => Promise<Res> | Res
): void {
  ipcMain.handle(channel, handler as (...args: unknown[]) => unknown)
}
