import { ipcMain } from 'electron'
import type { Storage } from '../services/storage'

export function registerConversationIpc(storage: Storage): void {
  ipcMain.handle('conversations:list', () => storage.listConversations())
  ipcMain.handle('conversations:create', () => storage.createConversation())
  ipcMain.handle('conversations:get', (_e, id: string) => storage.getConversation(id))
  ipcMain.handle('conversations:delete', (_e, id: string) => storage.deleteConversation(id))
}
