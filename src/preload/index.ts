import { contextBridge } from 'electron'
import { conversationsApi } from '@modules/conversations/preload'
import { templatesApi } from '@modules/templates/preload'
import { worldBooksApi } from '@modules/world-books/preload'
import { settingsApi } from '@modules/settings/preload'
import { chatApi } from '@modules/chat/preload'

const api = {
  ...conversationsApi,
  ...templatesApi,
  ...worldBooksApi,
  ...settingsApi,
  ...chatApi
}

export type RootApi = typeof api

contextBridge.exposeInMainWorld('api', api)

declare global {
  interface Window {
    api: RootApi
  }
}
