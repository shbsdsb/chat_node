import { ipcMain } from 'electron'
import type { AppConfig, Storage } from '../services/storage'
import type { LogConfig } from '../../shared/types'

export function registerSettingsIpc(storage: Storage): void {
  ipcMain.handle('settings:get', () => storage.loadConfig())
  ipcMain.handle('settings:set', (_e, config: AppConfig) => storage.saveConfig(config))
  ipcMain.handle('logConfig:get', () => storage.loadLogConfig())
  ipcMain.handle('logConfig:save', (_e, config: LogConfig) => storage.saveLogConfig(config))
}
