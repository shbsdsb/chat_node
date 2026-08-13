import { ChatError } from '@modules/chat/main/services/ai.service'
import { validateWorldBook } from '../services/worldBookEngine.service'
import { typedIpcMain } from '@core/ipc/safeIpc'
import type { WorldBookService } from '../services/worldBook.service'
import type { SettingsService } from '@modules/settings/main/services/settings.service'
import type { WorldBook } from '../../shared/worldBook.types'
import { WORLD_BOOK_CHANNELS as C } from './worldBook.channels'

export interface WorldBookIpcDeps {
  worldBooks: WorldBookService
  settings: Pick<SettingsService, 'loadConfig' | 'saveConfig'>
}

export function registerWorldBooksIpc({ worldBooks, settings }: WorldBookIpcDeps): void {
  typedIpcMain(C.list, () => worldBooks.listWorldBooks())
  typedIpcMain(C.get, (_e, id: string) => worldBooks.getWorldBook(id))
  typedIpcMain(C.create, () => worldBooks.createWorldBook())

  typedIpcMain(C.update, async (_e, worldBook: WorldBook) => {
    validateWorldBook(worldBook)
    await worldBooks.updateWorldBook(worldBook)
  })

  typedIpcMain(C.delete, async (_e, id: string) => {
    const config = await settings.loadConfig()
    if (config.activeWorldBookId === id) {
      await settings.saveConfig({ ...config, activeWorldBookId: null })
    }
    await worldBooks.deleteWorldBook(id)
  })

  typedIpcMain(C.setActive, async (_e, id: string | null) => {
    if (id !== null) {
      const wb = await worldBooks.getWorldBook(id)
      if (!wb) throw new ChatError('ERR_NO_WORLD_BOOK', '世界书不存在')
    }
    const config = await settings.loadConfig()
    await settings.saveConfig({ ...config, activeWorldBookId: id })
  })

  typedIpcMain(C.getActive, async () => {
    const config = await settings.loadConfig()
    return config.activeWorldBookId
  })
}
