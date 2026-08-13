import { join } from 'path'
import { log } from '@core/logger/logger.service'
import { DEFAULT_LOG_CONFIG } from '@core/logger/logger.types'
import type { LogConfig } from '@core/logger/logger.types'
import { readJsonFile, writeJsonFile } from '@core/storage/jsonStorage.service'
import { DEFAULT_CONFIG } from '../../shared/settings.types'
import type { AppConfig } from '../../shared/settings.types'

export interface SettingsService {
  loadConfig(): Promise<AppConfig>
  saveConfig(config: AppConfig): Promise<void>
  loadLogConfig(): Promise<LogConfig>
  saveLogConfig(config: LogConfig): Promise<void>
}

function configPath(dataDir: string): string {
  return join(dataDir, 'config.json')
}

function logConfigPath(dataDir: string): string {
  return join(dataDir, 'logConfig.json')
}

export function createSettingsService(dataDir: string): SettingsService {
  async function loadConfig(): Promise<AppConfig> {
    log('debug', 'GET', '后端', '本地', '读取配置')
    const raw = await readJsonFile<Partial<AppConfig>>(configPath(dataDir))
    if (raw == null) {
      log('debug', '200', '本地', '后端', '配置不存在,使用默认值')
      return { ...DEFAULT_CONFIG }
    }
    log('debug', '200', '本地', '后端', '配置已加载')
    return { ...DEFAULT_CONFIG, ...raw }
  }

  async function saveConfig(config: AppConfig): Promise<void> {
    log('debug', 'POST', '后端', '本地', '保存配置')
    await writeJsonFile(configPath(dataDir), config)
    log('debug', '200', '本地', '后端', '配置已保存')
  }

  async function loadLogConfig(): Promise<LogConfig> {
    log('debug', 'GET', '后端', '本地', '读取日志配置')
    const raw = await readJsonFile<Partial<LogConfig>>(logConfigPath(dataDir))
    if (raw == null) {
      log('debug', '200', '本地', '后端', '日志配置不存在,使用默认值')
      return { ...DEFAULT_LOG_CONFIG }
    }
    log('debug', '200', '本地', '后端', '日志配置已加载')
    return { ...DEFAULT_LOG_CONFIG, ...raw, apiInfo: { ...DEFAULT_LOG_CONFIG.apiInfo, ...raw.apiInfo } }
  }

  async function saveLogConfig(config: LogConfig): Promise<void> {
    log('debug', 'POST', '后端', '本地', '保存日志配置')
    await writeJsonFile(logConfigPath(dataDir), config)
    log('debug', '200', '本地', '后端', '日志配置已保存')
  }

  return { loadConfig, saveConfig, loadLogConfig, saveLogConfig }
}
