export interface AppConfig {
  apiKey: string
  baseUrl: string
  model: string
  activeTemplateId: string | null
  activeWorldBookId: string | null
}

export const DEFAULT_CONFIG: AppConfig = {
  apiKey: '',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  activeTemplateId: null,
  activeWorldBookId: null
}

export interface SettingsApi {
  getLogConfig(): Promise<import('@core/logger/logger.types').LogConfig>
  saveLogConfig(config: import('@core/logger/logger.types').LogConfig): Promise<void>
  getSettings(): Promise<AppConfig>
  saveSettings(config: AppConfig): Promise<void>
}
