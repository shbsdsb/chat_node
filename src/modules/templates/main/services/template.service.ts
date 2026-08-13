import { randomUUID } from 'crypto'
import { join } from 'path'
import { log } from '@core/logger/logger.service'
import { deleteFile, listJsonFiles, readJsonFile, safePath, writeJsonFile } from '@core/storage/jsonStorage.service'
import { migrateTemplate } from '@modules/chat/main/services/promptEngine.service'
import type { PromptTemplate, PromptTemplateSummary } from '../../shared/template.types'

export interface TemplateService {
  listTemplates(): Promise<PromptTemplateSummary[]>
  createTemplate(): Promise<PromptTemplate>
  getTemplate(id: string): Promise<PromptTemplate | null>
  updateTemplate(template: PromptTemplate): Promise<void>
  deleteTemplate(id: string): Promise<void>
}

function templatesDir(dataDir: string): string {
  return join(dataDir, 'templates')
}

export function createTemplateService(dataDir: string): TemplateService {
  async function listTemplates(): Promise<PromptTemplateSummary[]> {
    log('debug', 'GET', '后端', '本地', '读取模板目录')
    const dir = templatesDir(dataDir)
    const files = await listJsonFiles(dir)
    const summaries: PromptTemplateSummary[] = []
    for (const file of files) {
      const t = await readJsonFile<PromptTemplate>(join(dir, file))
      if (!t) continue
      summaries.push({ id: t.id, name: t.name, updatedAt: t.updatedAt })
    }
    const sorted = summaries.sort((a, b) => b.updatedAt - a.updatedAt)
    log('debug', '200', '本地', '后端', `模板 ${sorted.length} 个`)
    return sorted
  }

  async function createTemplate(): Promise<PromptTemplate> {
    log('debug', 'POST', '后端', '本地', '创建模板')
    const now = Date.now()
    const t: PromptTemplate = {
      id: randomUUID(),
      name: '新模板',
      createdAt: now,
      updatedAt: now,
      order: ['chat_history', 'user_input', 'character_before', 'character_after', 'system_depth', 'user_depth'],
      entries: []
    }
    await writeJsonFile(safePath(templatesDir(dataDir), t.id), t)
    log('debug', '200', '本地', '后端', `模板 ${t.id}`)
    return t
  }

  async function getTemplate(id: string): Promise<PromptTemplate | null> {
    log('debug', 'GET', '后端', '本地', `读取模板 ${id}`)
    // 非法 id 在此抛错(不被下方 catch 吞掉),与 deleteTemplate/updateTemplate 行为一致
    const path = safePath(templatesDir(dataDir), id)
    const t = await readJsonFile<PromptTemplate>(path)
    if (t == null) {
      log('debug', '404', '本地', '后端', `模板不存在 ${id}`)
      return null
    }
    log('debug', '200', '本地', '后端', `模板 ${id}`)
    return migrateTemplate(t)
  }

  async function updateTemplate(template: PromptTemplate): Promise<void> {
    log('debug', 'POST', '后端', '本地', `更新模板 ${template.id}`)
    const t = { ...migrateTemplate(template), updatedAt: Date.now() }
    await writeJsonFile(safePath(templatesDir(dataDir), t.id), t)
    log('debug', '200', '本地', '后端', `已保存 ${t.id}`)
  }

  async function deleteTemplate(id: string): Promise<void> {
    log('debug', 'DELETE', '后端', '本地', `删除模板 ${id}`)
    await deleteFile(safePath(templatesDir(dataDir), id))
    log('debug', '200', '本地', '后端', `已删除 ${id}`)
  }

  return { listTemplates, createTemplate, getTemplate, updateTemplate, deleteTemplate }
}
