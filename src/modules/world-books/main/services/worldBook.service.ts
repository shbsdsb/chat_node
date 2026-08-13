import { randomUUID } from 'crypto'
import { join } from 'path'
import { log } from '@core/logger/logger.service'
import { deleteFile, listJsonFiles, readJsonFile, safePath, writeJsonFile } from '@core/storage/jsonStorage.service'
import type { WorldBook, WorldBookSummary } from '../../shared/worldBook.types'

export interface WorldBookService {
  listWorldBooks(): Promise<WorldBookSummary[]>
  createWorldBook(): Promise<WorldBook>
  getWorldBook(id: string): Promise<WorldBook | null>
  updateWorldBook(worldBook: WorldBook): Promise<void>
  deleteWorldBook(id: string): Promise<void>
}

function worldBooksDir(dataDir: string): string {
  return join(dataDir, 'worldbooks')
}

export function createWorldBookService(dataDir: string): WorldBookService {
  async function listWorldBooks(): Promise<WorldBookSummary[]> {
    log('debug', 'GET', '后端', '本地', '读取世界书目录')
    const dir = worldBooksDir(dataDir)
    const files = await listJsonFiles(dir)
    const summaries: WorldBookSummary[] = []
    for (const file of files) {
      const wb = await readJsonFile<WorldBook>(join(dir, file))
      if (!wb) continue
      summaries.push({ id: wb.id, name: wb.name, updatedAt: wb.updatedAt })
    }
    const sorted = summaries.sort((a, b) => b.updatedAt - a.updatedAt)
    log('debug', '200', '本地', '后端', `世界书 ${sorted.length} 个`)
    return sorted
  }

  async function createWorldBook(): Promise<WorldBook> {
    log('debug', 'POST', '后端', '本地', '创建世界书')
    const now = Date.now()
    const wb: WorldBook = { id: randomUUID(), name: '新世界书', createdAt: now, updatedAt: now, entries: [] }
    await writeJsonFile(safePath(worldBooksDir(dataDir), wb.id), wb)
    log('debug', '200', '本地', '后端', `世界书 ${wb.id}`)
    return wb
  }

  async function getWorldBook(id: string): Promise<WorldBook | null> {
    log('debug', 'GET', '后端', '本地', `读取世界书 ${id}`)
    const path = safePath(worldBooksDir(dataDir), id)
    const wb = await readJsonFile<WorldBook>(path)
    if (wb) log('debug', '200', '本地', '后端', `世界书 ${id}`)
    else log('debug', '404', '本地', '后端', `世界书不存在 ${id}`)
    return wb
  }

  async function updateWorldBook(worldBook: WorldBook): Promise<void> {
    log('debug', 'POST', '后端', '本地', `更新世界书 ${worldBook.id}`)
    const wb = { ...worldBook, updatedAt: Date.now() }
    await writeJsonFile(safePath(worldBooksDir(dataDir), wb.id), wb)
    log('debug', '200', '本地', '后端', `已保存 ${wb.id}`)
  }

  async function deleteWorldBook(id: string): Promise<void> {
    log('debug', 'DELETE', '后端', '本地', `删除世界书 ${id}`)
    await deleteFile(safePath(worldBooksDir(dataDir), id))
    log('debug', '200', '本地', '后端', `已删除 ${id}`)
  }

  return { listWorldBooks, createWorldBook, getWorldBook, updateWorldBook, deleteWorldBook }
}
