import { ipcRenderer } from 'electron'
import type { SettingsApi } from '../shared/settings.types'
import { SETTINGS_CHANNELS as C } from '../main/ipc/settings.channels'

export const settingsApi: SettingsApi = {
  getLogConfig: () => ipcRenderer.invoke(C.getLogConfig),
  saveLogConfig: (config) => ipcRenderer.invoke(C.saveLogConfig, config),
  getSettings: () => ipcRenderer.invoke(C.get),
  saveSettings: (config) => ipcRenderer.invoke(C.set, config)
}
