import { ipcRenderer } from 'electron'
import type { WorldBooksApi } from '../shared/worldBook.types'
import { WORLD_BOOK_CHANNELS as C } from '../main/ipc/worldBook.channels'

export const worldBooksApi: WorldBooksApi = {
  listWorldBooks: () => ipcRenderer.invoke(C.list),
  getWorldBook: (id: string) => ipcRenderer.invoke(C.get, id),
  createWorldBook: () => ipcRenderer.invoke(C.create),
  updateWorldBook: (worldBook) => ipcRenderer.invoke(C.update, worldBook),
  deleteWorldBook: (id: string) => ipcRenderer.invoke(C.delete, id),
  setActiveWorldBook: (id: string | null) => ipcRenderer.invoke(C.setActive, id),
  getActiveWorldBook: () => ipcRenderer.invoke(C.getActive)
}
