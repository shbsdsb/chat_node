import { contextBridge, ipcRenderer } from 'electron'
import type { Api, AppConfig, ChatDeltaPayload, ChatDonePayload, ChatErrorPayload, PromptTemplate } from '../shared/types'

const api: Api = {
  listConversations: () => ipcRenderer.invoke('conversations:list'),
  createConversation: () => ipcRenderer.invoke('conversations:create'),
  getConversation: (id: string) => ipcRenderer.invoke('conversations:get', id),
  deleteConversation: (id: string) => ipcRenderer.invoke('conversations:delete', id),
  listTemplates: () => ipcRenderer.invoke('templates:list'),
  getTemplate: (id: string) => ipcRenderer.invoke('templates:get', id),
  createTemplate: () => ipcRenderer.invoke('templates:create'),
  updateTemplate: (template: PromptTemplate) => ipcRenderer.invoke('templates:update', template),
  deleteTemplate: (id: string) => ipcRenderer.invoke('templates:delete', id),
  setActiveTemplate: (id: string | null) => ipcRenderer.invoke('templates:setActive', id),
  getActiveTemplate: () => ipcRenderer.invoke('templates:getActive'),
  sendChat: (conversationId: string, content: string) => ipcRenderer.invoke('chat:send', conversationId, content),
  cancelChat: (conversationId: string) => ipcRenderer.invoke('chat:cancel', conversationId),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (config: AppConfig) => ipcRenderer.invoke('settings:set', config),
  onChatDelta: (cb: (payload: ChatDeltaPayload) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: ChatDeltaPayload) => cb(payload)
    ipcRenderer.on('chat:delta', listener)
    return () => ipcRenderer.removeListener('chat:delta', listener)
  },
  onChatDone: (cb: (payload: ChatDonePayload) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: ChatDonePayload) => cb(payload)
    ipcRenderer.on('chat:done', listener)
    return () => ipcRenderer.removeListener('chat:done', listener)
  },
  onChatError: (cb: (payload: ChatErrorPayload) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: ChatErrorPayload) => cb(payload)
    ipcRenderer.on('chat:error', listener)
    return () => ipcRenderer.removeListener('chat:error', listener)
  }
}

contextBridge.exposeInMainWorld('api', api)
