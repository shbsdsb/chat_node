import { ipcRenderer } from 'electron'
import type { ChatApi, ChatDeltaPayload, ChatDonePayload, ChatErrorPayload } from '../shared/chat.types'
import { CHAT_CHANNELS as C } from '../main/ipc/chat.channels'

export const chatApi: ChatApi = {
  sendChat: (conversationId: string, content: string) => ipcRenderer.invoke(C.send, conversationId, content),
  cancelChat: (conversationId: string) => ipcRenderer.invoke(C.cancel, conversationId),
  onChatDelta: (cb: (payload: ChatDeltaPayload) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: ChatDeltaPayload) => cb(payload)
    ipcRenderer.on(C.delta, listener)
    return () => ipcRenderer.removeListener(C.delta, listener)
  },
  onChatDone: (cb: (payload: ChatDonePayload) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: ChatDonePayload) => cb(payload)
    ipcRenderer.on(C.done, listener)
    return () => ipcRenderer.removeListener(C.done, listener)
  },
  onChatError: (cb: (payload: ChatErrorPayload) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: ChatErrorPayload) => cb(payload)
    ipcRenderer.on(C.error, listener)
    return () => ipcRenderer.removeListener(C.error, listener)
  }
}
