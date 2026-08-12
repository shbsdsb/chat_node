import { ipcMain } from 'electron'
import type { PromptTemplate } from '../../shared/types'
import type { Storage } from '../services/storage'
import { validateTemplate } from '../services/promptEngine'
import { ChatError } from '../services/ai'

export function registerTemplatesIpc(storage: Storage): void {
  ipcMain.handle('templates:list', () => storage.listTemplates())
  ipcMain.handle('templates:get', (_e, id: string) => storage.getTemplate(id))
  ipcMain.handle('templates:create', () => storage.createTemplate())

  ipcMain.handle('templates:update', async (_e, template: PromptTemplate) => {
    validateTemplate(template)
    await storage.updateTemplate(template)
  })

  ipcMain.handle('templates:delete', async (_e, id: string) => {
    const config = await storage.loadConfig()
    if (config.activeTemplateId === id) {
      await storage.saveConfig({ ...config, activeTemplateId: null })
    }
    await storage.deleteTemplate(id)
  })

  ipcMain.handle('templates:setActive', async (_e, id: string | null) => {
    if (id !== null) {
      const t = await storage.getTemplate(id)
      if (!t) throw new ChatError('ERR_NO_TEMPLATE', '模板不存在')
    }
    const config = await storage.loadConfig()
    await storage.saveConfig({ ...config, activeTemplateId: id })
  })

  ipcMain.handle('templates:getActive', async () => {
    const config = await storage.loadConfig()
    return config.activeTemplateId
  })
}
