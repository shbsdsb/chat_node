import { ipcMain } from 'electron'
import type { AppConfig, Storage } from '../services/storage'

export function registerSettingsIpc(storage: Storage): void {
  ipcMain.handle('settings:get', () => storage.loadConfig())
  ipcMain.handle('settings:set', (_e, config: AppConfig) => storage.saveConfig(config))
}
