/** 日志级别:debug/info/warn/error/fatal,数字越大越重要 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'fatal'

export interface LogConfig {
  level: LogLevel
  apiInfo: {
    accessDetails: boolean // 是否输出端点(model/baseUrl)
    prompt: boolean // 是否输出温度/重复度/最大token/组合后的提示词
  }
}

export const DEFAULT_LOG_CONFIG: LogConfig = {
  level: 'info',
  apiInfo: { accessDetails: true, prompt: true }
}
