import { typedIpcMain } from '@core/ipc/safeIpc'
import type { SettingsService } from '../services/settings.service'
import type { AppConfig } from '../../shared/settings.types'
import type { LogConfig } from '@core/logger/logger.types'
import { SETTINGS_CHANNELS as C } from './settings.channels'

export function registerSettingsIpc(service: SettingsService): void {
  typedIpcMain(C.get, () => service.loadConfig())
  typedIpcMain(C.set, (_e, config: AppConfig) => service.saveConfig(config))
  typedIpcMain(C.getLogConfig, () => service.loadLogConfig())
  typedIpcMain(C.saveLogConfig, (_e, config: LogConfig) => service.saveLogConfig(config))
}
