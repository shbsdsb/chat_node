import { ChatError } from '@modules/chat/main/services/ai.service'
import { validateTemplate } from '@modules/chat/main/services/promptEngine.service'
import { typedIpcMain } from '@core/ipc/safeIpc'
import type { TemplateService } from '../services/template.service'
import type { SettingsService } from '@modules/settings/main/services/settings.service'
import type { PromptTemplate } from '../../shared/template.types'
import { TEMPLATE_CHANNELS as C } from './template.channels'

export interface TemplateIpcDeps {
  templates: TemplateService
  settings: Pick<SettingsService, 'loadConfig' | 'saveConfig'>
}

export function registerTemplatesIpc({ templates, settings }: TemplateIpcDeps): void {
  typedIpcMain(C.list, () => templates.listTemplates())
  typedIpcMain(C.get, (_e, id: string) => templates.getTemplate(id))
  typedIpcMain(C.create, () => templates.createTemplate())

  typedIpcMain(C.update, async (_e, template: PromptTemplate) => {
    validateTemplate(template)
    await templates.updateTemplate(template)
  })

  typedIpcMain(C.delete, async (_e, id: string) => {
    const config = await settings.loadConfig()
    if (config.activeTemplateId === id) {
      await settings.saveConfig({ ...config, activeTemplateId: null })
    }
    await templates.deleteTemplate(id)
  })

  typedIpcMain(C.setActive, async (_e, id: string | null) => {
    if (id !== null) {
      const t = await templates.getTemplate(id)
      if (!t) throw new ChatError('ERR_NO_TEMPLATE', '模板不存在')
    }
    const config = await settings.loadConfig()
    await settings.saveConfig({ ...config, activeTemplateId: id })
  })

  typedIpcMain(C.getActive, async () => {
    const config = await settings.loadConfig()
    return config.activeTemplateId
  })
}
