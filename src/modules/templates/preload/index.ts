import { ipcRenderer } from 'electron'
import type { TemplatesApi } from '../shared/template.types'
import { TEMPLATE_CHANNELS as C } from '../main/ipc/template.channels'

export const templatesApi: TemplatesApi = {
  listTemplates: () => ipcRenderer.invoke(C.list),
  getTemplate: (id: string) => ipcRenderer.invoke(C.get, id),
  createTemplate: () => ipcRenderer.invoke(C.create),
  updateTemplate: (template) => ipcRenderer.invoke(C.update, template),
  deleteTemplate: (id: string) => ipcRenderer.invoke(C.delete, id),
  setActiveTemplate: (id: string | null) => ipcRenderer.invoke(C.setActive, id),
  getActiveTemplate: () => ipcRenderer.invoke(C.getActive)
}
